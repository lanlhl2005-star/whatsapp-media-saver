'use strict';
/**
 * electron-builder afterPack hook: fail the build if the packaged app is
 * missing the daemon's production node_modules (or bundled node.exe).
 *
 * Regression guard: the first installer shipped resources/daemon/src but
 * NOT resources/daemon/node_modules, so the daemon died instantly with
 * "Cannot find package 'pino'" and no QR code ever appeared. The
 * extraResources entries now carry an explicit filter ["** /*"] (no space)
 * to include node_modules; this hook verifies the result in the packed
 * output before the NSIS installer is built from it.
 */
const fs = require('node:fs');
const path = require('node:path');

const REQUIRED = [
  ['daemon', 'src', 'index.js'],
  ['daemon', 'node_modules', 'pino', 'package.json'],
  ['daemon', 'node_modules', 'better-sqlite3', 'package.json'],
  ['daemon', 'node_modules', '@whiskeysockets', 'baileys', 'package.json'],
];

function resourcesDir(context) {
  const { appOutDir, electronPlatformName } = context;
  return electronPlatformName === 'darwin'
    ? path.join(appOutDir, 'WhatsApp Media Saver.app', 'Contents', 'Resources')
    : path.join(appOutDir, 'resources');
}

exports.default = async function afterPack(context) {
  const resources = resourcesDir(context);
  const required = [...REQUIRED];
  if (context.electronPlatformName === 'win32') required.push(['node.exe']);

  const missing = required
    .map((parts) => path.join(resources, ...parts))
    .filter((p) => !fs.existsSync(p));

  if (missing.length > 0) {
    throw new Error(
      'afterPack: packaged app is missing required daemon files:\n' +
        missing.map((p) => `  - ${p}`).join('\n') +
        '\nCheck extraResources filter in package.json (must include node_modules).',
    );
  }
  console.log(`afterPack: daemon files verified under ${resources}`);
};
