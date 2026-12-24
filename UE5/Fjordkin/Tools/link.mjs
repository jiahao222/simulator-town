// Keep one source of truth for schedules, recipes, customs, costs and navigation.
import {createRequire} from 'node:module'
import {resolve,join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {mkdirSync,copyFileSync,writeFileSync} from 'node:fs'
const dir=resolve(process.argv[2]||'../../work')
const {build}=createRequire(join(dir,'package.json'))('esbuild')
mkdirSync('Bridge',{recursive:true})
const contents=[
 "export {lifeSummary,lifeReport,lifeView,YEAR_DAYS} from './lifeJournal.js'",
 "export {validReactions} from './matter.js'",
 "export {dialogueView} from './social/dialogue.js'",
 "export {library as socialLibrary} from './social/library.js'",
 "export {report as socialReport} from './social/runtime.js'",
 "export {sample as socialReadings} from './social/concepts.js'",
 "export {known,testimony,craftBonus,privateNotes,memoryTest} from './experience.js'",
 "export {stories,recollection} from './chronicle.js'",
 "export {inquiryView} from './inquiry.js'",
 "export {draw as frequencyDraw,voyage} from './checks.js'",
 "export {presentPursuit,interests,motives,longShip} from './pursuits.js'",
 "export {inventory,itemHints,algebra,programOp} from './atoms.js'",
 "export {situation,feasible,opportunity,hazardKey} from './storyDirector.js'",
 "export {campPoint,loose,handView,previewHand,canLift,campActor,handControl,witness,weather} from './handWorld.js'",
 "export {laborPose,motionCues} from './gestures.js'",
 "export {wildlifeView,animals,releaseSpec} from './wildlife.js'",
 "export {personalOutlook} from './foodMemory.js'",
 "export {workStores} from './routine.js'",
 "export {Tribe,costs} from './sim.js'",
 "export {createStudy} from './study.js'",
 "export {issueAction,directedTask,actionLabel,normalizeAction} from './actions.js'",
 "export {inspectGrace,parseInvocation} from './grace.js'",
 "export {normalizePlan,TOPICS} from './ideas.js'",
 "export {verbs as signals} from './customs.js'",
 "export {blessings} from './divinity.js'",
 "export {frontierReport} from './frontier.js'",
 "export {FACTIONS} from './factions.js'",
 "export {tickConflict} from './conflict.js'",
 "export {previewStory,cancelAction,SKILLS} from './actions.js'",
 "export {npcId,availableForNpc} from './npcIntent.js'",
 "export {buildSave,replaySaveSync} from './savegame.js'"
].join('\n')
await build({bundle:true,stdin:{contents,resolveDir:dir},outfile:'Bridge/world.mjs',format:'esm',platform:'node',target:'node20',charset:'utf8'})
for(const file of ['waterOath.json','voice_asr.py'])copyFileSync(join(dir,file),join('Bridge',file))

const script="import stories as s,json;print(json.dumps(dict({k:s.rules_for(k) for k in s.TOPICS},research=s.RESEARCH),ensure_ascii=False))"
const prompts=execFileSync('python',['-B','-X','utf8','-c',script],{cwd:dir,encoding:'utf8'})
writeFileSync('Bridge/prompts.json',JSON.stringify(JSON.parse(prompts),null,2))

