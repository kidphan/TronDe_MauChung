// Mo Edge / Chrome an, noi bang DevTools Protocol (WebSocket co san cua Node). Khong can Playwright.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BROWSERS = [
  process.env.TRON_DE_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
];

export async function open_browser(url, { width = 1280, height = 900, args = [] } = {}) {
  const exe = BROWSERS.find((p) => p && existsSync(p));
  if (!exe) { throw new Error('Khong thay Edge hoac Chrome. Dat bien TRON_DE_BROWSER.'); }
  const profile = mkdtempSync(join(tmpdir(), 'tron_de_'));
  const child = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--disable-extensions', `--window-size=${width},${height}`, ...args, 'about:blank'], { stdio: 'ignore' });
  const port_file = join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !existsSync(port_file); i++) { await new Promise((r) => setTimeout(r, 100)); }
  await new Promise((r) => setTimeout(r, 200));
  const port = readFileSync(port_file, 'utf8').split('\n')[0];
  /** Noi vao mot tab. Moi lenh co han 15 giay: trang treo thi bao hong ngay, khong cho mai. */
  const connect = async (ws_url) => {
    const socket = new WebSocket(ws_url);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    let next = 0;
    const waiting = new Map();
    const events = [];
    socket.onmessage = (m) => {
      const data = JSON.parse(m.data);
      if (!data.id) { events.push(data); return; }
      const w = waiting.get(data.id);
      if (!w) { return; }
      waiting.delete(data.id);
      clearTimeout(w.timer);
      data.error ? w.reject(new Error(data.error.message)) : w.resolve(data.result);
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++next;
      const timer = setTimeout(() => { waiting.delete(id); reject(new Error(`Qua 15 giay: ${method} ${(params.expression || '').slice(0, 160)}`)); }, 15000);
      waiting.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) { throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); }
      return r.result.value;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Log.enable');
    const go = async (target) => {
      const from = events.length;
      await send('Page.navigate', { url: target });
      for (let i = 0; i < 200 && !events.slice(from).some((e) => e.method === 'Page.loadEventFired'); i++) { await new Promise((r) => setTimeout(r, 50)); }
    };
    return { send, evaluate, events, go };
  };
  const list_pages = async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((p) => p.type === 'page');
  const { send, evaluate, events, go } = await connect((await list_pages())[0].webSocketDebuggerUrl);
  /** Mo them mot tab that trong cung trinh duyet (chung du luu tru). */
  const open_tab = async (target) => {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const tab = await connect((await list_pages()).find((p) => p.id === targetId).webSocketDebuggerUrl);
    await tab.go(target);
    return tab;
  };
  await go(url);
  const close = async () => {
    await send('Browser.close').catch(() => {});
    await new Promise((r) => { child.once('exit', r); setTimeout(r, 3000); });
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Edge con giu file, he thong tu don thu muc tam */ }
  };
  return { send, evaluate, events, go, open_tab, close };
}
