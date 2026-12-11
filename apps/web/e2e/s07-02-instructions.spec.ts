import { addSessionCookie } from './session';
import { expect, test, type Page } from '@playwright/test';

const ITEM_1_ID = '11111111-1111-4111-8111-111111111111';
const BLANK_1_ID = '22222222-2222-4222-8222-222222222222';
const OPT_1A_ID = '33333333-3333-4333-8333-333333333333';
const OPT_1B_ID = '44444444-4444-4444-8444-444444444444';
const ITEM_2_ID = '55555555-5555-4555-8555-555555555555';
const BLANK_2_ID = '66666666-6666-4666-8666-666666666666';
const OPT_2A_ID = '77777777-7777-4777-8777-777777777777';
const OPT_2B_ID = '88888888-8888-4888-8888-888888888888';

function makeStudentProfile(id: string, ageSegment: 'kids' | 'teens', name: string) {
  return {
    user: { id, name, email: `${id}@upwardenglish.local`, role: 'student' },
    student: {
      id,
      ageSegment,
      level: ageSegment === 'kids' ? 'A1' : 'B1',
      canSwitchInterface: ageSegment === 'teens',
      group: { id: `grp-${ageSegment}`, name: `Grupo ${ageSegment}` },
    },
    organizationId: 'org-s07-02',
  };
}

async function mockCommonStudentApis(page: Page, profile: ReturnType<typeof makeStudentProfile>) {
  await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
    route.fulfill({ status: 200, json: profile }),
  );
  await page.route('**/api/v1/feature-flags', (route) =>
    route.fulfill({ status: 200, json: { flags: { games: true, extra_content: true } } }),
  );
  await page.route('**/api/v1/me/assignments*', (route) =>
    route.fulfill({ status: 200, json: { items: [], total: 0, offset: 0, limit: 20 } }),
  );
  await page.route('**/api/v1/me/games*', (route) =>
    route.fulfill({ status: 200, json: { items: [], total: 0 } }),
  );
  await page.route('**/api/v1/me/progress', (route) =>
    route.fulfill({
      status: 200,
      json: { streak: { weeks: 1, forgivenessAvailable: true, activeWeeksSinceForgivenessUsed: 0, periodKey: null }, badges: [], activities: [] },
    }),
  );
}

test.describe('S07-02 · Consignas de Completar espacios y Examen en Kids y Teens', () => {
  test('muestra consigna personalizada, Escuchar en Kids, respaldo sin consigna y conserva visibilidad al reanudar', async ({
    page,
    context,
    baseURL,
  }) => {
    const token = `header.${Buffer.from(JSON.stringify({ role: 'student' })).toString('base64url')}.signature`;
    await addSessionCookie(context, token, baseURL);

    await page.addInitScript(() => {
      class MockUtterance {
        text: string;
        lang = '';
        rate = 1;
        onend: (() => void) | null = null;
        onerror: (() => void) | null = null;
        constructor(text: string) {
          this.text = text;
        }
      }
      const spoken: Array<{ text: string; lang: string }> = [];
      Object.defineProperty(window, '__spokenUtterances', { value: spoken, configurable: true });
      Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: MockUtterance, configurable: true });
      Object.defineProperty(window, 'speechSynthesis', {
        value: {
          getVoices: () => [{ name: 'Spanish CO', lang: 'es-CO', default: true }],
          addEventListener: () => {},
          removeEventListener: () => {},
          speak: (u: MockUtterance) => {
            spoken.push({ text: u.text, lang: u.lang });
            u.onend?.();
          },
          cancel: () => {},
        },
        configurable: true,
      });
    });

    const fbItems = [
      {
        id: ITEM_1_ID,
        prompt: `She {{${BLANK_1_ID}}} soccer every day.`,
        blanks: [{ id: BLANK_1_ID, options: [{ id: OPT_1A_ID, text: 'plays' }, { id: OPT_1B_ID, text: 'play' }] }],
      },
    ];
    const examItems = [
      { ...fbItems[0]!, weight: 60 },
      {
        id: ITEM_2_ID,
        prompt: `He {{${BLANK_2_ID}}} chess on Fridays.`,
        blanks: [{ id: BLANK_2_ID, options: [{ id: OPT_2A_ID, text: 'plays' }, { id: OPT_2B_ID, text: 'play' }] }],
        weight: 40,
      },
    ];

    for (const ageSegment of ['kids', 'teens'] as const) {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await mockCommonStudentApis(page, makeStudentProfile(`std-s07-${ageSegment}`, ageSegment, `Alumno ${ageSegment}`));

      let examLoads = 0;
      const examInstr = 'Responde cada oración con el verbo correcto en presente.';
      const fbInstr = 'Completa el espacio usando la forma correcta del verbo.';

      await page.route('**/api/v1/attempts/att-exam', (route) => {
        examLoads += 1;
        return route.fulfill({
          status: 200,
          json: {
            attempt: { id: 'att-exam', assignmentId: 'asg-1', attemptNumber: 1, status: 'in_progress' },
            activity: { id: 'act-exam', title: 'Present Simple Exam', type: 'exam', level: 'A1', config: { instructions: examInstr, items: examItems } },
            answers: examLoads > 1 ? { [ITEM_1_ID]: { [BLANK_1_ID]: OPT_1A_ID } } : {},
            mediaId: null,
            correction: null,
            attemptToken: 'tok-exam',
          },
        });
      });

      await page.route('**/api/v1/attempts/att-fb', (route) =>
        route.fulfill({
          status: 200,
          json: {
            attempt: { id: 'att-fb', assignmentId: 'asg-2', attemptNumber: 1, status: 'in_progress' },
            activity: { id: 'act-fb', title: 'Present Simple Fill', type: 'fill_blank', level: 'A1', config: { instructions: fbInstr, items: fbItems } },
            answers: {},
            mediaId: null,
            correction: null,
            attemptToken: 'tok-fb',
          },
        }),
      );

      await page.route('**/api/v1/attempts/att-fb-legacy', (route) =>
        route.fulfill({
          status: 200,
          json: {
            attempt: { id: 'att-fb-legacy', assignmentId: 'asg-3', attemptNumber: 1, status: 'in_progress' },
            activity: { id: 'act-fb-legacy', title: 'Legacy Fill', type: 'fill_blank', level: 'A1', config: { items: fbItems } },
            answers: {},
            mediaId: null,
            correction: null,
            attemptToken: 'tok-legacy',
          },
        }),
      );

      await page.goto('/actividad/att-exam');
      await expect(page.getByText(examInstr)).toBeVisible();
      if (ageSegment === 'kids') {
        const listenBtn = page.getByRole('button', { name: `Escuchar: ${examInstr}` });
        await expect(listenBtn).toBeVisible();
        await listenBtn.click();
        const spoken = await page.evaluate(() => (window as { __spokenUtterances?: Array<{ text: string; lang: string }> }).__spokenUtterances ?? []);
        expect(spoken.at(-1)).toEqual({ text: examInstr, lang: 'es-CO' });
      }
      await page.reload();
      await expect(page.getByText(examInstr)).toBeVisible();

      await page.goto('/actividad/att-fb');
      await expect(page.getByText(fbInstr)).toBeVisible();
      if (ageSegment === 'kids') {
        await expect(page.getByRole('button', { name: `Escuchar: ${fbInstr}` })).toBeVisible();
      }

      await page.goto('/actividad/att-fb-legacy');
      await expect(page.getByText('Completa los espacios en blanco con la palabra correcta:')).toBeVisible();
    }
  });
});
