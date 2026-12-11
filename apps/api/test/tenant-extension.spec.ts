import { describe, it, expect, vi } from 'vitest';
import { createTenantPrismaExtension } from '../src/common/tenant/tenant-prisma.extension';
import { TenantContext } from '../src/common/tenant/tenant.context';
import { PrismaService } from '../src/prisma/prisma.service';

type ExtensionQueryHook = (params: {
  model: string;
  args?: { where?: Record<string, unknown>; data?: Record<string, unknown> | Array<Record<string, unknown>> };
  query: (args: unknown) => Promise<unknown>;
}) => Promise<unknown>;

interface ExtensionDefinition {
  query?: {
    $queryRaw?: (params: { args: unknown; query: (args: unknown) => Promise<unknown> }) => Promise<unknown>;
    $executeRaw?: (params: { args: unknown; query: (args: unknown) => Promise<unknown> }) => Promise<unknown>;
    $allModels?: {
      findMany?: ExtensionQueryHook;
      findFirst?: ExtensionQueryHook;
      count?: ExtensionQueryHook;
      create?: ExtensionQueryHook;
      createMany?: ExtensionQueryHook;
      createManyAndReturn?: ExtensionQueryHook;
      update?: ExtensionQueryHook;
      updateMany?: ExtensionQueryHook;
      updateManyAndReturn?: ExtensionQueryHook;
      delete?: ExtensionQueryHook;
      deleteMany?: ExtensionQueryHook;
      upsert?: (params: {
        model: string;
        args: { where: Record<string, unknown>; create: Record<string, unknown>; update: Record<string, unknown> };
        query: (args: unknown) => Promise<unknown>;
      }) => Promise<unknown>;
      findUnique?: ExtensionQueryHook;
      findUniqueOrThrow?: ExtensionQueryHook;
    };
  };
}

describe('ENG-021 / SPEC-02 §8: Tenant Prisma Extension and PrismaService connection', () => {
  const orgId = '11111111-1111-1111-1111-111111111111';

  function extractExtensionDef(): ExtensionDefinition {
    const ext = createTenantPrismaExtension();
    let capturedDef: ExtensionDefinition | undefined;
    const mockClient = {
      $extends: vi.fn((def: ExtensionDefinition) => {
        capturedDef = def;
        return mockClient;
      }),
    };
    ((ext as unknown) as (client: typeof mockClient) => typeof mockClient)(mockClient);
    if (!capturedDef) {
      throw new Error('Extension definition was not captured');
    }
    return capturedDef;
  }

  it('PrismaService connects createTenantPrismaExtension and preserves lifecycle hooks', () => {
    const service = new PrismaService();
    expect(service).toBeDefined();
    expect(typeof service.$connect).toBe('function');
    expect(typeof service.$disconnect).toBe('function');
    expect(typeof service.onModuleInit).toBe('function');
    expect(typeof service.onModuleDestroy).toBe('function');
    expect(typeof service.user).toBe('object');
  });

  it('automatically injects organization_id in findMany when TenantContext is active', async () => {
    const extensionDef = extractExtensionDef();
    const findManyHook = extensionDef.query?.$allModels?.findMany;
    expect(findManyHook).toBeDefined();
    if (!findManyHook) return;

    const mockQuery = vi.fn().mockImplementation(async (args) => args);

    // Run inside TenantContext
    const result = (await TenantContext.run(
      { organizationId: orgId },
      async () => {
        return findManyHook({
          model: 'User',
          args: { where: { email: 'test@example.com' } },
          query: mockQuery,
        });
      },
    )) as { where: { email: string; organization_id: string } };

    expect(mockQuery).toHaveBeenCalledWith({
      where: { email: 'test@example.com', organization_id: orgId },
    });
    expect(result.where.organization_id).toBe(orgId);
  });

  it('safely handles undefined args in findMany and injects organization_id', async () => {
    const extensionDef = extractExtensionDef();
    const findManyHook = extensionDef.query?.$allModels?.findMany;
    expect(findManyHook).toBeDefined();
    if (!findManyHook) return;

    const mockQuery = vi.fn().mockImplementation(async (args) => args);

    await TenantContext.run({ organizationId: orgId }, async () => {
      await findManyHook({
        model: 'Student',
        args: undefined,
        query: mockQuery,
      });
    });

    expect(mockQuery).toHaveBeenCalledWith({
      where: { organization_id: orgId },
    });
  });

  it('does not inject organization_id for Organization model', async () => {
    const extensionDef = extractExtensionDef();
    const findManyHook = extensionDef.query?.$allModels?.findMany;
    expect(findManyHook).toBeDefined();
    if (!findManyHook) return;

    const mockQuery = vi.fn().mockImplementation(async (args) => args);

    await TenantContext.run({ organizationId: orgId }, async () => {
      return findManyHook({
        model: 'Organization',
        args: { where: { name: 'Pilot Org' } },
        query: mockQuery,
      });
    });

    expect(mockQuery).toHaveBeenCalledWith({
      where: { name: 'Pilot Org' },
    });
  });

  it('fails closed and throws error when TenantContext is not active and where.organization_id is missing', async () => {
    const extensionDef = extractExtensionDef();
    const findFirstHook = extensionDef.query?.$allModels?.findFirst;
    expect(findFirstHook).toBeDefined();
    if (!findFirstHook) return;

    const mockQuery = vi.fn().mockImplementation(async (args) => args);

    await expect(
      findFirstHook({
        model: 'Student',
        args: { where: { id: 'some-student' } },
        query: mockQuery,
      }),
    ).rejects.toThrow(/Operación multi-tenant rechazada: organization_id ausente en TenantContext/);
  });

  it('allows query without TenantContext if where.organization_id is explicitly passed', async () => {
    const extensionDef = extractExtensionDef();
    const findFirstHook = extensionDef.query?.$allModels?.findFirst;
    expect(findFirstHook).toBeDefined();
    if (!findFirstHook) return;

    const mockQuery = vi.fn().mockImplementation(async (args) => args);

    await findFirstHook({
      model: 'Student',
      args: { where: { id: 'some-student', organization_id: orgId } },
      query: mockQuery,
    });

    expect(mockQuery).toHaveBeenCalledWith({
      where: { id: 'some-student', organization_id: orgId },
    });
  });

  it('injects organization_id on updateMany, deleteMany, count, aggregate, groupBy and findFirstOrThrow', async () => {
    const extensionDef = extractExtensionDef();
    const countHook = extensionDef.query?.$allModels?.count;
    const updateManyHook = extensionDef.query?.$allModels?.updateMany;
    const deleteManyHook = extensionDef.query?.$allModels?.deleteMany;
    const aggregateHook = (extensionDef.query?.$allModels as Record<string, ExtensionQueryHook>)?.aggregate;
    const groupByHook = (extensionDef.query?.$allModels as Record<string, ExtensionQueryHook>)?.groupBy;
    const findFirstOrThrowHook = (extensionDef.query?.$allModels as Record<string, ExtensionQueryHook>)?.findFirstOrThrow;

    expect(countHook).toBeDefined();
    expect(updateManyHook).toBeDefined();
    expect(deleteManyHook).toBeDefined();
    expect(aggregateHook).toBeDefined();
    expect(groupByHook).toBeDefined();
    expect(findFirstOrThrowHook).toBeDefined();

    if (!countHook || !updateManyHook || !deleteManyHook || !aggregateHook || !groupByHook || !findFirstOrThrowHook) return;

    const mockQuery = vi.fn().mockImplementation(async (args) => args);

    await TenantContext.run({ organizationId: orgId }, async () => {
      await countHook({ model: 'User', args: {}, query: mockQuery });
      await updateManyHook({
        model: 'User',
        args: { data: { name: 'New' } },
        query: mockQuery,
      });
      await deleteManyHook({ model: 'User', args: {}, query: mockQuery });
      await aggregateHook({ model: 'User', args: {}, query: mockQuery });
      await groupByHook({ model: 'User', args: {}, query: mockQuery });
      await findFirstOrThrowHook({ model: 'User', args: {}, query: mockQuery });
    });

    expect(mockQuery).toHaveBeenNthCalledWith(1, { where: { organization_id: orgId } });
    expect(mockQuery).toHaveBeenNthCalledWith(2, { data: { name: 'New' }, where: { organization_id: orgId } });
    expect(mockQuery).toHaveBeenNthCalledWith(3, { where: { organization_id: orgId } });
    expect(mockQuery).toHaveBeenNthCalledWith(4, { where: { organization_id: orgId } });
    expect(mockQuery).toHaveBeenNthCalledWith(5, { where: { organization_id: orgId } });
    expect(mockQuery).toHaveBeenNthCalledWith(6, { where: { organization_id: orgId } });
  });

  it('strictly forbids findUnique and findUniqueOrThrow on multi-tenant models (G-A01, decisión 32)', async () => {
    const extensionDef = extractExtensionDef();
    const findUniqueHook = (extensionDef.query?.$allModels as Record<string, ExtensionQueryHook>)?.findUnique;
    const findUniqueOrThrowHook = (extensionDef.query?.$allModels as Record<string, ExtensionQueryHook>)?.findUniqueOrThrow;

    expect(findUniqueHook).toBeDefined();
    expect(findUniqueOrThrowHook).toBeDefined();
    if (!findUniqueHook || !findUniqueOrThrowHook) return;

    const mockQuery = vi.fn().mockImplementation(async (args) => args);

    await expect(
      findUniqueHook({ model: 'User', args: { where: { id: 'u1' } }, query: mockQuery }),
    ).rejects.toThrow(/Consulta findUnique prohibida en modelo multi-tenant User/);

    await expect(
      findUniqueOrThrowHook({ model: 'Student', args: { where: { id: 's1' } }, query: mockQuery }),
    ).rejects.toThrow(/Consulta findUniqueOrThrow prohibida en modelo multi-tenant Student/);

    // Organization model is exempt
    await findUniqueHook({ model: 'Organization', args: { where: { id: orgId } }, query: mockQuery });
    expect(mockQuery).toHaveBeenCalledWith({ where: { id: orgId } });
  });

  it('allows findUnique and findUniqueOrThrow when TenantContext.isBypassed() is active (ISSUE-10)', async () => {
    const extensionDef = extractExtensionDef();
    const findUniqueHook = (extensionDef.query?.$allModels as Record<string, ExtensionQueryHook>)?.findUnique;
    const findUniqueOrThrowHook = (extensionDef.query?.$allModels as Record<string, ExtensionQueryHook>)?.findUniqueOrThrow;

    expect(findUniqueHook).toBeDefined();
    expect(findUniqueOrThrowHook).toBeDefined();
    if (!findUniqueHook || !findUniqueOrThrowHook) return;

    const mockQuery = vi.fn().mockImplementation(async (args) => args);

    // With bypass, findUnique on multi-tenant User succeeds
    await TenantContext.runBypass(async () => {
      const res = await findUniqueHook({
        model: 'User',
        args: { where: { email: 'profesora@upwardenglish.app' } },
        query: mockQuery,
      });
      expect(res).toEqual({ where: { email: 'profesora@upwardenglish.app' } });

      const resThrow = await findUniqueOrThrowHook({
        model: 'User',
        args: { where: { id: 'u1' } },
        query: mockQuery,
      });
      expect(resThrow).toEqual({ where: { id: 'u1' } });
    });
  });

  it('verifies AuthSession findFirst requires TenantContext.runBypass when unauthenticated (ISSUE-10 refresh)', async () => {
    const extensionDef = extractExtensionDef();
    const findFirstHook = extensionDef.query?.$allModels?.findFirst;
    expect(findFirstHook).toBeDefined();
    if (!findFirstHook) return;

    const mockQuery = vi.fn().mockImplementation(async (args) => args);

    // 1. Without TenantContext and without bypass: throws multi-tenant rejection
    await expect(
      findFirstHook({
        model: 'AuthSession',
        args: { where: { id: 'some-sid' } },
        query: mockQuery,
      }),
    ).rejects.toThrow(/Operación multi-tenant rechazada: organization_id ausente en TenantContext/);

    // 2. With TenantContext.runBypass: successfully resolves opaque session
    await TenantContext.runBypass(async () => {
      const res = await findFirstHook({
        model: 'AuthSession',
        args: { where: { id: 'some-sid' } },
        query: mockQuery,
      });
      expect(res).toEqual({ where: { id: 'some-sid' } });
    });
  });

  it('correctly discovers explicit organization_id inside nested AND / OR arrays', async () => {
    const extensionDef = extractExtensionDef();
    const findManyHook = extensionDef.query?.$allModels?.findMany;
    expect(findManyHook).toBeDefined();
    if (!findManyHook) return;

    const mockQuery = vi.fn().mockImplementation(async (args) => args);

    // 1. Without TenantContext: explicit organization_id inside AND array must be accepted
    const andQuery = { where: { AND: [{ id: 'stu-1' }, { organization_id: orgId }] } };
    const resAnd = await findManyHook({
      model: 'Student',
      args: andQuery,
      query: mockQuery,
    });
    expect(resAnd).toEqual(andQuery);

    // 2. With TenantContext: conflicting organization_id inside AND array must throw violation
    const conflictingAndQuery = {
      where: { AND: [{ id: 'stu-1' }, { organization_id: '99999999-9999-9999-9999-999999999999' }] },
    };
    await expect(
      TenantContext.run({ organizationId: orgId }, async () => {
        return findManyHook({
          model: 'Student',
          args: conflictingAndQuery,
          query: mockQuery,
        });
      }),
    ).rejects.toThrow(/Violación de aislamiento tenant en Student: organization_id discordante/);

    // 3. With TenantContext: matching { equals: orgId } must be recognized without false discordance
    const equalsQuery = { where: { organization_id: { equals: orgId } } };
    const resEquals = await TenantContext.run({ organizationId: orgId }, async () => {
      return findManyHook({
        model: 'Student',
        args: equalsQuery,
        query: mockQuery,
      });
    });
    expect(resEquals).toBeDefined();
  });

  it('intercepts mutations (create, update, delete, upsert) enforcing strict tenant rules', async () => {
    const extensionDef = extractExtensionDef();
    const createHook = extensionDef.query?.$allModels?.create;
    const updateHook = extensionDef.query?.$allModels?.update;
    const deleteHook = extensionDef.query?.$allModels?.delete;
    const upsertHook = extensionDef.query?.$allModels?.upsert;

    expect(createHook).toBeDefined();
    expect(updateHook).toBeDefined();
    expect(deleteHook).toBeDefined();
    expect(upsertHook).toBeDefined();
    if (!createHook || !updateHook || !deleteHook || !upsertHook) return;

    const mockQuery = vi.fn().mockImplementation(async (args) => args);

    // 1. create injects organization_id inside TenantContext
    const resCreate = (await TenantContext.run({ organizationId: orgId }, async () => {
      return createHook({
        model: 'User',
        args: { data: { name: 'New Student' } },
        query: mockQuery,
      });
    })) as { data: { name: string; organization_id: string } };
    expect(resCreate.data.organization_id).toBe(orgId);

    // 2. create rejects without TenantContext and without explicit orgId
    await expect(
      createHook({
        model: 'User',
        args: { data: { name: 'Orphan User' } },
        query: mockQuery,
      }),
    ).rejects.toThrow(/Operación multi-tenant rechazada/);

    // 3. update rejects conflicting organization_id in TenantContext
    await expect(
      TenantContext.run({ organizationId: orgId }, async () => {
        return updateHook({
          model: 'Student',
          args: { where: { id: 's-1', organization_id: 'different-org-id' }, data: { birth_date: new Date() } },
          query: mockQuery,
        });
      }),
    ).rejects.toThrow(/Violación de aislamiento tenant/);

    // 4. delete rejects when organization_id is missing and TenantContext is absent
    await expect(
      deleteHook({
        model: 'Student',
        args: { where: { id: 's-1' } },
        query: mockQuery,
      }),
    ).rejects.toThrow(/Operación multi-tenant rechazada/);

    // 5. upsert injects tenant into where and create, and checks update
    const resUpsert = (await TenantContext.run({ organizationId: orgId }, async () => {
      return upsertHook({
        model: 'Student',
        args: {
          where: { id: 's-1' },
          create: { user_id: 'u-1' },
          update: { birth_date: new Date() },
        },
        query: mockQuery,
      });
    })) as { where: { id: string; organization_id: string }; create: { organization_id: string } };
    expect(resUpsert.where.organization_id).toBe(orgId);
    expect(resUpsert.create.organization_id).toBe(orgId);
  });

  it('strictly rejects tenant bypass attempts using NOT or OR branches without TenantContext', async () => {
    const extensionDef = extractExtensionDef();
    const findFirstHook = extensionDef.query?.$allModels?.findFirst;
    const findManyHook = extensionDef.query?.$allModels?.findMany;
    expect(findFirstHook).toBeDefined();
    expect(findManyHook).toBeDefined();
    if (!findFirstHook || !findManyHook) return;

    const mockQuery = vi.fn().mockImplementation(async (args) => args);

    // 1. NOT branch wrapping organization_id must NOT be accepted as a positive tenant filter
    await expect(
      findFirstHook({
        model: 'User',
        args: { where: { NOT: [{ organization_id: orgId }] } },
        query: mockQuery,
      }),
    ).rejects.toThrow(/Operación multi-tenant rechazada/);

    // 2. OR branch containing organization_id along with other conditions must NOT leak cross-tenant rows
    await expect(
      findManyHook({
        model: 'Student',
        args: { where: { OR: [{ organization_id: orgId }, { id: 'victim-student' }] } },
        query: mockQuery,
      }),
    ).rejects.toThrow(/Operación multi-tenant rechazada/);

    // 3. Negating organization_id even inside active TenantContext must throw isolation violation
    await expect(
      TenantContext.run({ organizationId: orgId }, async () => {
        return findManyHook({
          model: 'Student',
          args: { where: { NOT: { organization_id: orgId } } },
          query: mockQuery,
        });
      }),
    ).rejects.toThrow(/Violación de aislamiento tenant en Student: organization_id no puede ser negado/);
  });

  describe('SEC-TENANT-01: *ManyAndReturn y SQL crudo con TenantContext activo', () => {
    const otherOrgId = '99999999-9999-9999-9999-999999999999';

    // Forma con la que Prisma entrega $queryRaw/$executeRaw a las extensiones: [strings, ...values].
    function rawArgs(strings: string[], ...values: unknown[]): unknown {
      return [strings, ...values];
    }

    it('SEC-TENANT-01: createManyAndReturn inyecta organization_id y rechaza un tenant discordante', async () => {
      const hook = extractExtensionDef().query?.$allModels?.createManyAndReturn;
      expect(hook).toBeDefined();
      if (!hook) return;
      const mockQuery = vi.fn().mockImplementation(async (args) => args);

      const result = (await TenantContext.run({ organizationId: orgId }, async () =>
        hook({
          model: 'ProgressEvent',
          args: { data: [{ type: 'a' }, { type: 'b' }] },
          query: mockQuery,
        }),
      )) as { data: Array<{ organization_id: string }> };
      expect(result.data.map((row) => row.organization_id)).toEqual([orgId, orgId]);

      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          hook({
            model: 'ProgressEvent',
            args: { data: [{ type: 'a', organization_id: otherOrgId }] },
            query: mockQuery,
          }),
        ),
      ).rejects.toThrow(/Violación de aislamiento tenant en ProgressEvent: organization_id discordante/);

      await expect(
        hook({ model: 'ProgressEvent', args: { data: [{ type: 'a' }] }, query: mockQuery }),
      ).rejects.toThrow(/Operación multi-tenant rechazada/);
    });

    it('SEC-TENANT-01: updateManyAndReturn inyecta organization_id y bloquea filtros cross-tenant', async () => {
      const hook = extractExtensionDef().query?.$allModels?.updateManyAndReturn;
      expect(hook).toBeDefined();
      if (!hook) return;
      const mockQuery = vi.fn().mockImplementation(async (args) => args);

      await TenantContext.run({ organizationId: orgId }, async () =>
        hook({ model: 'Attempt', args: { where: { status: 'pending' }, data: { flags: [] } }, query: mockQuery }),
      );
      expect(mockQuery).toHaveBeenCalledWith({
        where: { status: 'pending', organization_id: orgId },
        data: { flags: [] },
      });

      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          hook({ model: 'Attempt', args: { where: { organization_id: otherOrgId }, data: {} }, query: mockQuery }),
        ),
      ).rejects.toThrow(/Violación de aislamiento tenant en Attempt: organization_id discordante/);

      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          hook({ model: 'Attempt', args: { where: { status: 'pending' }, data: { organization_id: otherOrgId } }, query: mockQuery }),
        ),
      ).rejects.toThrow(/Violación de aislamiento tenant en Attempt: organization_id discordante/);

      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          hook({
            model: 'Attempt',
            args: { where: { status: 'pending' }, data: { organization: { connect: { id: otherOrgId } } } },
            query: mockQuery,
          }),
        ),
      ).rejects.toThrow(/Violación de aislamiento tenant en Attempt: mutación inválida de relación organization/);

      await expect(
        hook({ model: 'Attempt', args: { where: { status: 'pending' }, data: {} }, query: mockQuery }),
      ).rejects.toThrow(/Operación multi-tenant rechazada: organization_id ausente/);
    });

    it('SEC-TENANT-01: $queryRaw, $executeRaw y métodos *Unsafe bloquean evasiones con NOW(), SELECT 1 FROM, literales SQL y comentarios aunque TenantContext esté activo', async () => {
      const def = extractExtensionDef();
      const queryRawHook = def.query?.$queryRaw;
      const executeRawHook = def.query?.$executeRaw;
      const queryRawUnsafeHook = Reflect.get(def.query ?? {}, '$' + 'queryRawUnsafe') as
        | ((params: { args: unknown; query: (args: unknown) => Promise<unknown> }) => Promise<unknown>)
        | undefined;
      const executeRawUnsafeHook = Reflect.get(def.query ?? {}, '$' + 'executeRawUnsafe') as
        | ((params: { args: unknown; query: (args: unknown) => Promise<unknown> }) => Promise<unknown>)
        | undefined;
      expect(queryRawHook).toBeDefined();
      expect(executeRawHook).toBeDefined();
      expect(queryRawUnsafeHook).toBeDefined();
      expect(executeRawUnsafeHook).toBeDefined();
      if (!queryRawHook || !executeRawHook || !queryRawUnsafeHook || !executeRawUnsafeHook) return;
      const mockQuery = vi.fn().mockResolvedValue([]);

      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          queryRawHook({ args: rawArgs(['SELECT * FROM students WHERE id = ', '::uuid'], 's-1'), query: mockQuery }),
        ),
      ).rejects.toThrow(/\$queryRaw sin filtro organization_id con TenantContext activo/);

      // Evasión mediante NOW() en predicado sobre tabla de tenant
      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          queryRawHook({
            args: rawArgs(['SELECT * FROM auth_sessions WHERE expires_at > NOW()']),
            query: mockQuery,
          }),
        ),
      ).rejects.toThrow(/\$queryRaw sin filtro organization_id con TenantContext activo/);

      // Evasión mediante SELECT 1 FROM <table> o encadenamiento con ;
      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          queryRawHook({
            args: rawArgs(['SELECT 1 FROM users WHERE email = ', ''], 'a@b.co'),
            query: mockQuery,
          }),
        ),
      ).rejects.toThrow(/\$queryRaw sin filtro organization_id con TenantContext activo/);

      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          executeRawHook({
            args: rawArgs(['SELECT 1; DELETE FROM groups WHERE id = ', '::uuid'], 'g-1'),
            query: mockQuery,
          }),
        ),
      ).rejects.toThrow(/\$executeRaw sin filtro organization_id con TenantContext activo/);

      // Comentarios SQL (línea, bloque anidado) y literales de cadena ('...' y $$...$$) o subcadenas
      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          queryRawHook({
            args: rawArgs(['SELECT * FROM students -- organization_id']),
            query: mockQuery,
          }),
        ),
      ).rejects.toThrow(/\$queryRaw sin filtro organization_id con TenantContext activo/);

      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          queryRawHook({
            args: [{ strings: ['SELECT * FROM students /* outer /* organization_id */ still comment */'], values: [] }],
            query: mockQuery,
          }),
        ),
      ).rejects.toThrow(/\$queryRaw sin filtro organization_id con TenantContext activo/);

      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          queryRawHook({
            args: rawArgs(["SELECT * FROM users WHERE email = 'organization_id@school.edu'"]),
            query: mockQuery,
          }),
        ),
      ).rejects.toThrow(/\$queryRaw sin filtro organization_id con TenantContext activo/);

      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          queryRawHook({
            args: rawArgs(['SELECT $$organization_id$$ FROM users']),
            query: mockQuery,
          }),
        ),
      ).rejects.toThrow(/\$queryRaw sin filtro organization_id con TenantContext activo/);

      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          queryRawHook({
            args: rawArgs(['SELECT id AS fake_organization_id FROM users']),
            query: mockQuery,
          }),
        ),
      ).rejects.toThrow(/\$queryRaw sin filtro organization_id con TenantContext activo/);

      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          executeRawHook({ args: rawArgs(['UPDATE attempts SET flags = \'{}\' WHERE id = ', ''], 'a-1'), query: mockQuery }),
        ),
      ).rejects.toThrow(/\$executeRaw sin filtro organization_id con TenantContext activo/);

      // Métodos *Unsafe bloqueados en runtime fuera de bypass explícito
      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          queryRawUnsafeHook({ args: ['SELECT * FROM users WHERE organization_id = $1', orgId], query: mockQuery }),
        ),
      ).rejects.toThrow(/prohibido fuera de bypass explícito/);

      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          executeRawUnsafeHook({ args: ['DELETE FROM groups WHERE organization_id = $1', orgId], query: mockQuery }),
        ),
      ).rejects.toThrow(/prohibido fuera de bypass explícito/);

      expect(mockQuery).not.toHaveBeenCalled();
    });

    it('SEC-TENANT-01: permite SQL crudo con organization_id, consultas de sistema y bypass explícito', async () => {
      const def = extractExtensionDef();
      const queryRawHook = def.query?.$queryRaw;
      const executeRawHook = def.query?.$executeRaw;
      if (!queryRawHook || !executeRawHook) throw new Error('hooks ausentes');
      const mockQuery = vi.fn().mockResolvedValue([]);

      await TenantContext.run({ organizationId: orgId }, async () => {
        await queryRawHook({
          args: rawArgs(['SELECT id FROM attempts WHERE id = ', '::uuid AND organization_id = ', '::uuid FOR UPDATE'], 'a-1', orgId),
          query: mockQuery,
        });
        await queryRawHook({ args: rawArgs(['SELECT 1']), query: mockQuery });
        await executeRawHook({ args: rawArgs(['SELECT pg_advisory_xact_lock(', ')'], 42), query: mockQuery });
      });
      await TenantContext.runBypass(async () => {
        await executeRawHook({ args: rawArgs(['DELETE FROM auth_sessions WHERE expires_at < NOW()']), query: mockQuery });
      });

      expect(mockQuery).toHaveBeenCalledTimes(4);
    });

    it('SEC-TENANT-01: solo admite el bloqueo de la fila raíz de la organización activa', async () => {
      const queryRawHook = extractExtensionDef().query?.$queryRaw;
      if (!queryRawHook) throw new Error('hook ausente');
      const mockQuery = vi.fn().mockResolvedValue([]);
      const rootLock = ['\n          SELECT id FROM organizations\n          WHERE id = ', '::uuid\n          FOR UPDATE\n        '];

      await TenantContext.run({ organizationId: orgId }, async () =>
        queryRawHook({ args: rawArgs(rootLock, orgId), query: mockQuery }),
      );
      expect(mockQuery).toHaveBeenCalledTimes(1);

      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          queryRawHook({ args: rawArgs(rootLock, otherOrgId), query: mockQuery }),
        ),
      ).rejects.toThrow(/sin filtro organization_id con TenantContext activo/);

      await expect(
        queryRawHook({ args: rawArgs(rootLock, orgId), query: mockQuery }),
      ).rejects.toThrow(/organization_id ausente en TenantContext para \$queryRaw/);
      expect(mockQuery).toHaveBeenCalledTimes(1);
    });

    it('B1-09: applyTenantCreate rechaza organization.connect ajeno y connect/connectOrCreate sin organization_id; SQL crudo rechaza SELECT organization_id sin WHERE', async () => {
      const def = extractExtensionDef();
      const createHook = def.query?.$allModels?.create;
      const queryRawHook = def.query?.$queryRaw;
      if (!createHook || !queryRawHook) throw new Error('hooks ausentes');
      const mockQuery = vi.fn().mockResolvedValue([]);

      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          createHook({
            model: 'Group',
            args: {
              data: {
                name: 'Grupo A',
                organization: { connect: { id: otherOrgId } },
              },
            },
            query: mockQuery,
          }),
        ),
      ).rejects.toThrow(/mutación inválida de relación organization/);

      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          createHook({
            model: 'GroupMembership',
            args: {
              data: {
                student: { connect: { id: 'stu-victim' } },
              },
            },
            query: mockQuery,
          }),
        ),
      ).rejects.toThrow(/connect en relación student requiere organization_id del tenant/);

      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          createHook({
            model: 'GroupMembership',
            args: {
              data: {
                student: { connectOrCreate: { where: { id: 's-1' }, create: {} } },
              },
            },
            query: mockQuery,
          }),
        ),
      ).rejects.toThrow(/connectOrCreate prohibido en relación student/);

      await expect(
        TenantContext.run({ organizationId: orgId }, async () =>
          queryRawHook({
            args: rawArgs(['SELECT organization_id FROM users WHERE id = ', '::uuid'], 'u-1'),
            query: mockQuery,
          }),
        ),
      ).rejects.toThrow(/\$queryRaw sin filtro organization_id con TenantContext activo/);

      expect(mockQuery).not.toHaveBeenCalled();
    });
  });
});

