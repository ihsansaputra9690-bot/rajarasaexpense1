import fs from 'fs';
import path from 'path';
import esbuild from 'esbuild';

const rootDir = process.cwd();
const distAssetsDir = path.join(rootDir, 'dist', 'assets');
const outHtmlPath = path.join(rootDir, 'public', 'raja-rasa-expense-modern.html');

function findCompiledCss() {
  if (!fs.existsSync(distAssetsDir)) {
    throw new Error('dist/assets directory not found. Run vite build first before building standalone HTML.');
  }
  const files = fs.readdirSync(distAssetsDir).filter((f) => f.endsWith('.css'));
  if (files.length === 0) {
    throw new Error('No compiled CSS bundle found in dist/assets.');
  }
  return files.map((f) => fs.readFileSync(path.join(distAssetsDir, f), 'utf8')).join('\n');
}

async function main() {
  const cssContent = findCompiledCss().replace(/<\/style/gi, '<\\/style');

  const result = await esbuild.build({
    entryPoints: [path.join(rootDir, 'src', 'main.tsx')],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    minify: true,
    jsx: 'automatic',
    define: {
      'process.env.NODE_ENV': '"production"'
    },
    plugins: [
      {
        name: 'ignore-css-imports',
        setup(build) {
          build.onResolve({ filter: /\.css$/ }, (args) => ({
            path: args.path,
            namespace: 'css-stub'
          }));
          build.onLoad({ filter: /.*/, namespace: 'css-stub' }, () => ({
            contents: '',
            loader: 'js'
          }));
        }
      }
    ]
  });

  const jsBundle = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

  const standaloneHtml = `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Raja Rasa Expense — PT Raja Rasa Kuliner (Standalone)</title>
    <meta name="description" content="Sistem Pengajuan Dana, Approval Berjenjang, Pencairan, dan Monitoring LPJ PT Raja Rasa Kuliner." />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
    <style>${cssContent}</style>
  </head>
  <body>
    <div id="root"></div>
    <script>${jsBundle}</script>
  </body>
</html>
`;

  fs.mkdirSync(path.dirname(outHtmlPath), { recursive: true });
  fs.writeFileSync(outHtmlPath, standaloneHtml, 'utf8');
  const sizeKb = Math.round(Buffer.byteLength(standaloneHtml, 'utf8') / 1024);
  console.log(`Generated standalone HTML: ${outHtmlPath} (${sizeKb} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
