// The original six-board recipe describes construction. Installed boards
// are a separate ledger so dismantling cannot refund reclaimed timber twice.
export const capacity = 6
export function gateBoards(gate) {
  const n = gate.boards === undefined ? (gate.placed ? capacity : 0) : gate.boards
  if (
    !Number.isInteger(n) ||
    n < 0 ||
    n > capacity ||
    (!gate.placed && n !== 0) ||
    (gate.placed && ((!gate.verified && n !== capacity) || gate.plan?.wood !== capacity))
  )
    throw new Error('水门闸板数量或用料不符')
  return n
}
export function gateState(world) {
  const count = gateBoards(world.gate)
  const closed = world.gate.built && !world.opened && count > 0
  const hold = closed ? count / capacity : 0
  const label = !world.gate.built
    ? '未建'
    : !count
      ? '空槽'
      : world.opened
        ? '放水'
        : count === capacity
          ? '蓄水'
          : '低挡'
  return { count, closed, hold, label }
}
export function setBoards(world, target) {
  const gate = world.gate
  if (!gate.verified || !gate.built || !gate.placed) throw new Error('请先建造并验收水门')
  if (!Number.isInteger(target) || target < 0 || target > capacity)
    throw new Error('闸板数量必须在 0 至 6 之间')
  const before = gateState(world)
  const recovered = before.count - target
  if (!recovered) return world
  if (world.salvage + recovered < 0)
    throw new Error('还缺 ' + (-recovered - world.salvage) + ' 份旧木，请先回收材料。')
  return {
    ...world,
    revision: world.revision + 1,
    gate: { ...gate, boards: target },
    salvage: world.salvage + recovered,
    opened: target > 0 && world.opened,
  }
}
