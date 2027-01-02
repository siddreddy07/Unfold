import { describe, expect, it } from 'vitest';
import { tidy } from '../../src/ai/tidy';
import { diagramBuilder } from '../../src/ai/diagram';

// Rebuilt from a drawing gpt-oss-120b made: arrows naming shapes by their words, not their ids.
const reply = `u(User)
s[Auth Server]
t[JWT]
k[Cookie]
c[Client]
r[Protected Resource]
v{Verify JWT}
User>Auth Server validate credentials
Auth Server>JWT generate token
JWT>Cookie set HttpOnly cookie
Cookie>Client store cookie
Client>Protected Resource send request with cookie
Protected Resource>Verify JWT verify token
Verify JWT>Protected Resource allow access`;

describe('arrows that name shapes by their words', () => {
  it('keeps what follows the name on the arrow, and makes no new box', () => {
    expect(tidy(reply).slice(7)).toEqual([
      'u>s validate credentials', 's>t generate token', 't>k set HttpOnly cookie', 'k>c store cookie',
      'c>r send request with cookie', 'r>v verify token', 'v>r allow access',
    ]);
  });
  it('still makes a box for a longer name of its own', () => {
    expect(tidy('a[Auth]\nb[App]\nb>Auth Server Cluster')).toContain('Auth_Server_Cluster[Auth Server Cluster]');
  });
});

// A reply gpt-oss-120b really sent: one id for every shape, and the real names written after it.
const muddled = `Authentication with JWBT and cookies.

a[User]   box: user initiates login
a[Login Page]   box: login form
a[Auth Server]   box: validates credentials
a[JWT | token]   box: generated JWT
a[Cookie]   box: set HttpOnly cookie with JWT
a[Protected Resource]   box: endpoint requiring auth
a(User)   oval: user after login
a>Login Page start login
Login Page>a Auth Server credentials
Auth Server>a JWT token created
JWT token>a Cookie set cookie
Cookie>a Protected Resource request with cookie
Protected Resource>a User access granted
= Diagram shows JWT generation and storage in HttpOnly cookie for authentication.
Why JWT in cookie: centralizes token handling, leverages browser cookie management. 
Why cookie HttpOnly: protects token from client-side script access.`;

describe('one id used for every shape', () => {
  const lines = tidy(muddled);
  it('joins the shapes the names say, in a chain, with no box of its own invention', () => {
    expect(lines.filter((l) => l.includes('>'))).toEqual([
      'a>a_2 start login', 'a_2>a_3 credentials', 'a_3>a_4 created', 'a_4>a_5 set cookie', 'a_5>a_6 request with cookie', 'a_6>a access granted',
    ]);
    expect(lines.filter((l) => /^\w+[[({]/.test(l)).length).toBe(7);
  });
  it('keeps the reasons written without their = sign', () => {
    expect(lines.filter((l) => l.startsWith('= ')).length).toBe(3);
  });
});

describe('a bar in a label', () => {
  const draw = (line: string) => diagramBuilder([], { els: new Map(), text: '' }, {} as never, { x: 0, y: 0 })(line)[0];
  it('is a formula only when what is before it could be one', () => {
    for (const f of ['C2H5OH', 'H2SO4', 'SO4^2-', 'NaCl', 'KOH', 'CH3-R', 'Ca(OH)2']) expect(draw(`a[${f} | name]`).bare, f).toBe(true);
    for (const f of ['JWT', 'API', 'SQL', 'JSON', 'DNS']) expect(draw(`a[${f} | token]`).bare, f).toBeFalsy();
  });
});

describe('two arrows between the same two shapes', () => {
  it('curve to opposite sides, so their words do not collide', () => {
    const els = diagramBuilder([], { els: new Map(), text: '' }, {} as never, { x: 0, y: 0 })('a[Auth server]\nb[Resource]\na>b returns resource\nb>a validates JWT');
    const [one, two] = els.filter((e) => e.kind === 'arrow');
    // A bend is measured from the way the arrow points, so the same number is the other side.
    expect(one.bend).toBeTruthy();
    expect(two.bend).toBe(one.bend);
  });
});
