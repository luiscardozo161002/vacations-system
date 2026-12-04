import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { VacationsSdk } from '../src';
import { json, mockFetch } from './mock-fetch';

const baseUrl = 'http://api.test';

let restore: () => void = () => undefined;

afterEach(() => restore());

const setup = (handler: Parameters<typeof mockFetch>[0]) => {
  const mock = mockFetch(handler);
  restore = mock.restore;
  let expired = 0;
  const sdk = new VacationsSdk({ baseUrl, onSessionExpired: () => { expired += 1; } });
  return { sdk, calls: mock.calls, expiredCount: () => expired };
};

const deferredResponse = () => {
  let resolve!: (response: Response) => void;
  const response = new Promise<Response>((finish) => { resolve = finish; });
  return { response, resolve };
};

describe('sdk.auth', () => {
  it('login deja la sesión en cookies y marca la sesión como iniciada', async () => {
    const { sdk, calls } = setup(() => json(200, { expiresIn: 900, user: { user_id: 1 } }));

    await sdk.auth.login({ email: 'ana@empresa.com', password: 'secreta', remember: true });

    assert.equal(calls[0].url, `${baseUrl}/api/v1/auth/login`);
    assert.deepEqual(calls[0].body, { email: 'ana@empresa.com', password: 'secreta', remember: true });
    assert.equal(calls[0].credentials, 'include');
    assert.equal(sdk.auth.isAuthenticated(), true);
  });

  it('un login fallido no marca la sesión', async () => {
    const { sdk } = setup(() => json(401, { error: { code: 'INVALID_CREDENTIALS' } }));

    await assert.rejects(sdk.auth.login({ username: 'ana', password: 'mala' }));

    assert.equal(sdk.auth.isAuthenticated(), false);
  });

  it('logout cierra la sesión y pide a la API borrar las cookies', async () => {
    const { sdk, calls } = setup(() => new Response(null, { status: 204 }));
    await sdk.auth.login({ username: 'ana', password: 'secreta' }).catch(() => undefined);

    await sdk.auth.logout();

    assert.equal(sdk.auth.isAuthenticated(), false);
    const last = calls[calls.length - 1];
    assert.equal(last.url, `${baseUrl}/api/v1/auth/logout`);
    assert.equal(last.method, 'POST');
  });

  it('restore recupera al usuario cuando la cookie sigue vigente', async () => {
    const { sdk } = setup(() => json(200, { user_id: 1, email: 'ana@empresa.com' }));

    const user = await sdk.auth.restore();

    assert.equal(user?.email, 'ana@empresa.com');
    assert.equal(sdk.auth.isAuthenticated(), true);
  });

  it('restore devuelve null sin avisar de expiración cuando no hay sesión', async () => {
    const { sdk, expiredCount } = setup(() => json(401, { error: { code: 'UNAUTHORIZED' } }));

    assert.equal(await sdk.auth.restore(), null);
    assert.equal(sdk.auth.isAuthenticated(), false);
    assert.equal(expiredCount(), 0);
  });

  it('restore renueva con la cookie de renovación cuando la de acceso venció', async () => {
    let renewed = false;
    const { sdk, calls } = setup((call) => {
      if (call.url.endsWith('/auth/refresh')) {
        renewed = true;
        return json(200, { expiresIn: 900 });
      }
      return renewed ? json(200, { user_id: 1, email: 'ana@empresa.com' }) : json(401, {});
    });

    const user = await sdk.auth.restore();

    assert.equal(user?.user_id, 1);
    assert.equal(calls.filter((call) => call.url.endsWith('/auth/refresh')).length, 1);
  });

  it('changePassword usa las cookies nuevas que entrega la API', async () => {
    const { sdk, calls } = setup(() => json(200, { expiresIn: 900 }));

    await sdk.auth.changePassword({ currentPassword: 'vieja', newPassword: 'NuevaClave1' });

    assert.equal(calls[0].url, `${baseUrl}/api/v1/auth/me/password`);
    assert.equal(calls[0].credentials, 'include');
  });

  it('una renovación pendiente conserva el logout aunque termine correctamente', async () => {
    const pending = deferredResponse();
    const { sdk, expiredCount } = setup((call) =>
      call.url.endsWith('/auth/refresh') ? pending.response : new Response(null, { status: 204 }),
    );
    const refresh = sdk.auth.refresh();
    await sdk.auth.logout();
    pending.resolve(json(200, { expiresIn: 900 }));

    assert.equal(await refresh, false);
    assert.equal(sdk.auth.isAuthenticated(), false);
    assert.equal(expiredCount(), 0);
  });

  for (const status of [200, 401, 403, 500]) {
    it(`una renovación anterior con estado ${status} conserva el login posterior`, async () => {
      const pending = deferredResponse();
      const { sdk, expiredCount } = setup((call) =>
        call.url.endsWith('/auth/refresh') ? pending.response : json(200, { expiresIn: 900, user: { user_id: 2 } }),
      );

      const refresh = sdk.auth.refresh();
      await sdk.auth.login({ username: 'new-account', password: 'test-only' });
      pending.resolve(json(status, status === 200 ? { expiresIn: 900 } : { error: { code: 'REFRESH_FAILED' } }));

      assert.equal(await refresh, false);
      assert.equal(sdk.auth.isAuthenticated(), true);
      assert.equal(expiredCount(), 0);
    });
  }

  it('la sesión nueva renueva con su propia petición mientras finaliza la anterior', async () => {
    const oldPending = deferredResponse();
    const newPending = deferredResponse();
    let refreshes = 0;
    const { sdk, calls } = setup((call) => {
      if (!call.url.endsWith('/auth/refresh')) return json(200, { expiresIn: 900, user: { user_id: 2 } });
      refreshes += 1;
      return refreshes === 1 ? oldPending.response : newPending.response;
    });

    const oldRefresh = sdk.auth.refresh();
    await sdk.auth.login({ username: 'new-account', password: 'test-only' });
    const newRefresh = sdk.auth.refresh();
    assert.notEqual(newRefresh, oldRefresh);
    assert.equal(sdk.auth.refresh(), newRefresh);
    assert.equal(calls.filter((call) => call.url.endsWith('/auth/refresh')).length, 2);

    oldPending.resolve(json(401, { error: { code: 'INVALID_REFRESH_TOKEN' } }));
    assert.equal(await oldRefresh, false);
    assert.equal(sdk.auth.isAuthenticated(), true);

    newPending.resolve(json(200, { expiresIn: 900 }));
    assert.equal(await newRefresh, true);
  });
});
