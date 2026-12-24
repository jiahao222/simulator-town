import {createRequire} from 'node:module'
import {resolve} from 'node:path'
const dir=resolve(process.argv[2]||'../../work')
const {build}=createRequire(resolve(dir,'package.json'))('esbuild')
await build({entryPoints:['Tools/rehearse.js'],nodePaths:[resolve(dir,'node_modules')],bundle:true,minify:true,legalComments:'eof',charset:'utf8',outfile:'Rehearsal/game.js',platform:'browser',target:'es2022'})