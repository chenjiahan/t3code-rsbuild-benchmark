const { globSync, readFileSync } = require('node:fs');
const { dirname, resolve } = require('node:path');
const { stripTypeScriptTypes } = require('node:module');

module.exports = function (code) {
  const cwd = dirname(this.resourcePath);
  if (this.resourcePath.endsWith('pdfDocument.ts')) {
    return code.replace(/import\.meta\.glob<string>\(\s*"([^"]+)",[^)]+\)/g, (_, pattern) => {
      const files = globSync(pattern, { cwd }).sort();
      if (!files.length) throw new Error('Empty PDF asset glob: ' + pattern);
      return (
        '{' +
        files
          .map((file) => JSON.stringify(file) + ': require(' + JSON.stringify(file + '?url') + ')')
          .join(',') +
        '}'
      );
    });
  }
  if (this.resourcePath.endsWith('heicDecoder.ts'))
    return code.replace('@vite-ignore', 'webpackIgnore: true');
  if (this.resourcePath.endsWith('pcmWorklet.ts')) {
    const resampler = resolve(cwd, 'pcmResampler.ts');
    this.addDependency(resampler);
    return stripTypeScriptTypes(
      code.replace(/^import .*?;/, () => readFileSync(resampler, 'utf8')),
    );
  }
  if (/[/\\]fonts[/\\]dist[/\\]index\.js$/.test(this.resourcePath)) {
    // Node-only imports and the optional, uninstalled international font pack
    // use the library's own native import and missing-pack handling.
    return code.replace(
      /import\((fsName|urlName|"@betteroffice\/fonts-intl")\)/g,
      'import(/* webpackIgnore: true */ $1)',
    );
  }
  // Match the upstream Vite plugin. Ship whole CJK fonts without their slices.
  return code.replace(/^[ \t]*"[^"\n/]+\/[^"\n]*": \(\) => new URL\([^\n]*\),?[ \t]*$/gm, '');
};
