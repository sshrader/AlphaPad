import { build } from 'esbuild';
import fs from 'node:fs';
const browser = { bundle: true, format: 'iife', platform: 'browser', target: 'es2020', minify: true, logLevel: 'info', legalComments: 'none' };
// The wallet and launchpad code, loaded only by the launch page.
await build({
  ...browser, entryPoints: ['src/launch/launch.js'], outfile: 'dist/launch.js', globalName: 'PadLaunch', inject: ['src/launch/shim.js'],
  define: { global: 'globalThis', 'process.env.NODE_ENV': '"production"' }, footer: { js: 'window.PadLaunch=PadLaunch;' },
});
// The chat and the plain pages.
await build({ ...browser, entryPoints: { pad: 'src/pad/main.js', launchpage: 'src/pad/launchpage.js', office: 'src/pad/office.js', plain: 'src/pad/plain.js' }, outdir: 'dist' });
// Live voice, loaded only by people who join the trading floor.
await build({ ...browser, entryPoints: ['src/pad/voicelib.js'], outfile: 'dist/voice.js', globalName: 'PadVoice', footer: { js: 'window.PadVoice=PadVoice;' } });
fs.writeFileSync('dist/build.txt', Date.now().toString(36));
