import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { draco, dedup, weld } from '@gltf-transform/functions'
import draco3d from 'draco3dgltf'
import { towns } from '../skill-engine/towns.js'
import { exhibitionPlan } from '../skill-engine/town-plan.js'
import { glb } from '../skills/model-town/scripts/node-glb.mjs'
import { writeFile } from 'node:fs/promises'
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    'draco3d.encoder': await draco3d.createEncoderModule(),
    'draco3d.decoder': await draco3d.createDecoderModule(),
  })
for (const town of towns)
  for (const style of ['real', 'tech', 'storybook']) {
    const name = town.id + '-' + style
    const plan = exhibitionPlan(town, style)
    const orig = await glb(town, plan, true)
    const doc = await io.readBinary(orig)
    await doc.transform(
      dedup(),
      weld(),
      draco({ quantizePosition: 15, quantizeNormal: 10, quantizeColor: 10, quantizeTexcoord: 14 }),
    )
    const bytes = await io.writeBinary(doc)
    const rebuilt = await io.readBinary(bytes)
    const check = rebuilt
      .getRoot()
      .listNodes()
      .filter((o) => o.getExtras().id)
    if (check.length !== 24 || new Set(check.map((o) => o.getExtras().id)).size !== 24)
      throw Error('invalid GLB: ' + name)
    console.log(
      name,
      orig.length,
      bytes.length,
      rebuilt
        .getRoot()
        .listTextures()
        .reduce((s, t) => s + t.getImage().byteLength, 0),
      check.length,
    )
    await writeFile(new URL(name + '.glb', import.meta.url), bytes)
  }
