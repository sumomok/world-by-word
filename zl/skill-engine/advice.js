// A model may rank a verified option or abstain. It never supplies operations.
export function readAdvice(answer, size) {
  if (
    !Number.isSafeInteger(size) ||
    size < 1 ||
    !answer ||
    typeof answer !== 'object' ||
    Object.keys(answer).some((key) => key !== 'index' && key !== 'reason') ||
    (answer.index !== null &&
      (!Number.isInteger(answer.index) || answer.index < 0 || answer.index >= size)) ||
    typeof answer.reason !== 'string' ||
    !answer.reason.trim() ||
    answer.reason.length > 240
  )
    throw new Error('推荐编号或说明无效')
  return { index: answer.index, reason: answer.reason.trim() }
}
