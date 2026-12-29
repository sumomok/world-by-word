// The build step embeds only the validated example plans. This module
// replaces the entire model provider interface in the offline edition.
export const offline = true
export async function provider() {
  return null
}
export async function example(asset) {
  const examples = JSON.parse(document.getElementById('samples').textContent)
  if (!Object.hasOwn(examples, asset)) throw Error('未收录此图纸。')
  return examples[asset]
}
export async function generate() {
  throw Error('请复制建模指令，导入模型返回的图纸。')
}
