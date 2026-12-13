/**
 * Simulacro de carga del piloto Upward English (20 logins/min, 10 audios Speaking, polling docente 30 s).
 *
 * Ejecución contra contenedor Docker equivalente a Render Starter (512 MB / 0,5 vCPU):
 *   docker run --rm --network englove_default -v "$PWD/loadtests:/scripts:ro" ^
 *     -e BASE_URL=http://upward-api-load:3001 -e WEB_ORIGIN=http://localhost:3000 ^
 *     -e COOKIE_PREFIX=upward_english_local_ -e AUDIO_FIXTURE=/scripts/fixtures/sample-speaking.webm ^
 *     grafana/k6:latest run /scripts/pilot-load.k6.js
 *
 * Ejecución local directa con k6.exe:
 *   k6 run -e BASE_URL=http://127.0.0.1:3001 loadtests/pilot-load.k6.js
 */
import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import exec from 'k6/execution';
import { Trend } from 'k6/metrics';

const BASE_URL = (__ENV.BASE_URL || 'http://127.0.0.1:3001').replace(/\/+$/, '');
const WEB_ORIGIN = (__ENV.WEB_ORIGIN || 'http://localhost:3000').replace(/\/+$/, '');
const COOKIE_PREFIX = __ENV.COOKIE_PREFIX || 'upward_english_local_';
const TEACHER_EMAIL = __ENV.TEACHER_EMAIL || 'profesora@upwardenglish.app';
const TEACHER_PASSWORD = __ENV.TEACHER_PASSWORD || 'UpwardEnglish2026!';
const STUDENT_PASSWORD = __ENV.STUDENT_PASSWORD || 'VolumeStudent2026!';
const AUDIO_FIXTURE = __ENV.AUDIO_FIXTURE || './fixtures/sample-speaking.webm';

const audioBytes = open(AUDIO_FIXTURE, 'b');

export const pilotLoginDuration = new Trend('pilot_login_duration', true);
export const pilotAudioFlowDuration = new Trend('pilot_audio_flow_duration', true);
export const pilotTeacherPollDuration = new Trend('pilot_teacher_poll_duration', true);

export const options = {
  scenarios: {
    classroom_students: {
      executor: 'per-vu-iterations',
      exec: 'classroomStudentFlow',
      vus: 20,
      iterations: 1,
      maxDuration: '2m',
    },
    teacher_panel_polling: {
      executor: 'constant-vus',
      exec: 'teacherPanelPolling',
      vus: 1,
      duration: '95s',
    },
  },
  thresholds: {
    pilot_login_duration: ['p(95)<2100'],
    pilot_teacher_poll_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
    checks: ['rate==1'],
  },
};

function extractAccessCookie(response) {
  const cookieName = `${COOKIE_PREFIX}access_token`;
  const entries = response.cookies && response.cookies[cookieName];
  if (entries && entries.length > 0 && entries[0].value) {
    return `${cookieName}=${entries[0].value}`;
  }
  const setCookie = response.headers['Set-Cookie'] || response.headers['set-cookie'];
  if (typeof setCookie === 'string') {
    const match = new RegExp(`${cookieName}=([^;]+)`).exec(setCookie);
    if (match && match[1]) {
      return `${cookieName}=${match[1]}`;
    }
  }
  return '';
}

function teacherHeaders(cookieHeader, extra = {}) {
  return {
    Cookie: cookieHeader,
    Origin: WEB_ORIGIN,
    'Content-Type': 'application/json',
    ...extra,
  };
}

export function setup() {
  const healthRes = http.get(`${BASE_URL}/health`, { tags: { name: 'health' } });
  if (healthRes.status !== 200) {
    fail(`/health respondió HTTP ${healthRes.status}`);
  }

  const loginRes = http.post(
    `${BASE_URL}/api/v1/auth/login`,
    JSON.stringify({ email: TEACHER_EMAIL, password: TEACHER_PASSWORD }),
    {
      headers: { Origin: WEB_ORIGIN, 'Content-Type': 'application/json' },
      tags: { name: 'teacher_login' },
    },
  );
  if (loginRes.status !== 200) {
    fail(`Login docente en setup falló con HTTP ${loginRes.status}`);
  }

  const teacherCookie = extractAccessCookie(loginRes);
  if (!teacherCookie) {
    fail('No se obtuvo cookie de acceso docente en setup');
  }

  const groupsRes = http.get(`${BASE_URL}/api/v1/groups?archived=false&limit=100`, {
    headers: { Cookie: teacherCookie },
    tags: { name: 'setup_groups' },
  });
  if (groupsRes.status !== 200) {
    fail(`GET /groups falló con HTTP ${groupsRes.status}`);
  }
  const groupIds = (groupsRes.json('items') || []).map((g) => g.id).filter(Boolean);
  if (groupIds.length === 0) {
    fail('No existen grupos activos en la base de volumen');
  }

  const speakingTitle = `Pilot Load Speaking ${Date.now()}`;
  const createActRes = http.post(
    `${BASE_URL}/api/v1/activities`,
    JSON.stringify({
      title: speakingTitle,
      type: 'speaking',
      level: 'A1',
      config: {
        prompt: 'Introduce yourself and describe your favorite hobby.',
        minDurationSeconds: 2,
        maxDurationSeconds: 120,
      },
      expectedDurationSeconds: 120,
      minPlausibleSeconds: 2,
    }),
    { headers: teacherHeaders(teacherCookie), tags: { name: 'setup_create_activity' } },
  );
  if (createActRes.status !== 201) {
    fail(`POST /activities falló con HTTP ${createActRes.status}: ${createActRes.body}`);
  }
  const activityId = createActRes.json('id');

  const publishRes = http.post(
    `${BASE_URL}/api/v1/activities/${activityId}/publish`,
    null,
    { headers: teacherHeaders(teacherCookie), tags: { name: 'setup_publish_activity' } },
  );
  if (publishRes.status !== 200) {
    fail(`POST /activities/:id/publish falló con HTTP ${publishRes.status}: ${publishRes.body}`);
  }

  const nowMs = Date.now();
  const opensAt = new Date(nowMs - 30 * 60 * 1000).toISOString();
  const dueAt = new Date(nowMs + 2 * 60 * 60 * 1000).toISOString();
  const assignRes = http.post(
    `${BASE_URL}/api/v1/assignments`,
    JSON.stringify({ activityId, groupIds, opensAt, dueAt }),
    { headers: teacherHeaders(teacherCookie), tags: { name: 'setup_create_assignment' } },
  );
  if (assignRes.status !== 201) {
    fail(`POST /assignments falló con HTTP ${assignRes.status}: ${assignRes.body}`);
  }
  const assignmentIds = (assignRes.json('items') || []).map((item) => item.id).filter(Boolean);

  return {
    teacherCookie,
    activityId,
    assignmentIds,
    speakingTitle,
  };
}

export function classroomStudentFlow(data) {
  const studentIdx = exec.scenario.iterationInTest + 1;
  // Distribuye 20 inicios de sesión dentro de 1 minuto (0 s .. 47,5 s)
  sleep((studentIdx - 1) * 2.5);

  const padded = String(studentIdx).padStart(4, '0');
  const email = `student.vol.${padded}@upwardenglish.app`;

  const loginRes = http.post(
    `${BASE_URL}/api/v1/auth/login`,
    JSON.stringify({ email, password: STUDENT_PASSWORD }),
    {
      headers: { Origin: WEB_ORIGIN, 'Content-Type': 'application/json' },
      tags: { name: 'student_login' },
    },
  );
  pilotLoginDuration.add(loginRes.timings.duration);

  const studentCookie = extractAccessCookie(loginRes);
  const loginOk = check(loginRes, {
    'student login HTTP 200': (r) => r.status === 200,
    'student cookie presente': () => Boolean(studentCookie),
  });
  if (!loginOk) {
    return;
  }

  // Solo los primeros 10 alumnos ejecutan subida de audio y transcodificación real
  if (studentIdx > 10) {
    return;
  }

  const flowStart = Date.now();

  const listRes = http.get(`${BASE_URL}/api/v1/me/assignments`, {
    headers: { Cookie: studentCookie },
    tags: { name: 'student_assignments' },
  });
  const listOk = check(listRes, {
    'me/assignments HTTP 200': (r) => r.status === 200,
  });
  if (!listOk) {
    return;
  }

  const cards = listRes.json('items') || [];
  const targetCard = cards.find(
    (card) =>
      card &&
      card.activity &&
      (card.activity.id === data.activityId || card.activity.title === data.speakingTitle),
  );
  const assignmentId = targetCard ? targetCard.id : '';
  const hasAssignment = check(targetCard, {
    'asignación speaking visible para alumno': () => Boolean(assignmentId),
  });
  if (!hasAssignment) {
    return;
  }

  const startRes = http.post(
    `${BASE_URL}/api/v1/assignments/${assignmentId}/attempts`,
    null,
    {
      headers: { Cookie: studentCookie, Origin: WEB_ORIGIN },
      tags: { name: 'start_attempt' },
    },
  );
  const startOk = check(startRes, {
    'start attempt HTTP 201': (r) => r.status === 201,
  });
  if (!startOk) {
    return;
  }

  const attemptId = startRes.json('attempt.id');
  const attemptToken = startRes.json('attemptToken');

  const uploadUrlRes = http.post(
    `${BASE_URL}/api/v1/media/upload-url`,
    JSON.stringify({
      attemptId,
      mimeType: 'audio/webm',
      sizeBytes: audioBytes.byteLength,
    }),
    {
      headers: {
        Cookie: studentCookie,
        Origin: WEB_ORIGIN,
        'Content-Type': 'application/json',
        'x-attempt-token': attemptToken,
      },
      tags: { name: 'media_upload_url' },
    },
  );
  const urlOk = check(uploadUrlRes, {
    'media upload-url HTTP 201': (r) => r.status === 201,
  });
  if (!urlOk) {
    return;
  }

  const mediaId = uploadUrlRes.json('mediaId');
  const uploadUrl = uploadUrlRes.json('uploadUrl');

  const putRes = http.put(uploadUrl, audioBytes, {
    headers: { 'Content-Type': 'audio/webm' },
    tags: { name: 'r2_put_audio' },
  });
  const putOk = check(putRes, {
    'PUT audio presigned HTTP 200': (r) => r.status === 200,
  });
  if (!putOk) {
    return;
  }

  const confirmRes = http.post(
    `${BASE_URL}/api/v1/media/${mediaId}/confirm`,
    null,
    {
      headers: {
        Cookie: studentCookie,
        Origin: WEB_ORIGIN,
        'x-attempt-token': attemptToken,
      },
      tags: { name: 'media_confirm' },
    },
  );
  const confirmOk = check(confirmRes, {
    'media confirm HTTP 200': (r) => r.status === 200,
  });
  if (!confirmOk) {
    return;
  }

  const completeRes = http.post(
    `${BASE_URL}/api/v1/attempts/${attemptId}/complete`,
    JSON.stringify({ mediaId }),
    {
      headers: {
        Cookie: studentCookie,
        Origin: WEB_ORIGIN,
        'Content-Type': 'application/json',
        'x-attempt-token': attemptToken,
      },
      tags: { name: 'attempt_complete' },
    },
  );
  check(completeRes, {
    'complete speaking attempt HTTP 200': (r) => r.status === 200,
  });

  pilotAudioFlowDuration.add(Date.now() - flowStart);
}

export function teacherPanelPolling(data) {
  const endpoints = [
    ['poll_reminders', `${BASE_URL}/api/v1/dashboard/reminders`],
    ['poll_reviews_queue', `${BASE_URL}/api/v1/reviews/queue?limit=20`],
    ['poll_stats_overview', `${BASE_URL}/api/v1/stats/overview`],
    ['poll_stats_leaderboard', `${BASE_URL}/api/v1/stats/leaderboard`],
    ['poll_stats_games_leaderboard', `${BASE_URL}/api/v1/stats/games-leaderboard`],
  ];

  for (let i = 0; i < endpoints.length; i++) {
    const [tagName, url] = endpoints[i];
    const res = http.get(url, {
      headers: { Cookie: data.teacherCookie },
      tags: { name: tagName },
    });
    pilotTeacherPollDuration.add(res.timings.duration);
    check(res, {
      [`${tagName} HTTP 200`]: (r) => r.status === 200,
    });
  }

  sleep(30);
}

export function teardown(data) {
  if (!data || !data.teacherCookie) {
    return;
  }
  const headers = teacherHeaders(data.teacherCookie);
  const assignmentIds = data.assignmentIds || [];
  for (let i = 0; i < assignmentIds.length; i++) {
    http.post(`${BASE_URL}/api/v1/assignments/${assignmentIds[i]}/cancel`, null, {
      headers,
      tags: { name: 'teardown_cancel_assignment' },
    });
  }
  if (data.activityId) {
    http.post(`${BASE_URL}/api/v1/activities/${data.activityId}/archive`, null, {
      headers,
      tags: { name: 'teardown_archive_activity' },
    });
  }
}
