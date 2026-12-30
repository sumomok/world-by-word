// Same client for a local rule, a human's configured browser, and an LLM.
// decide() must return quickly; background planning may update future decisions.
export function connect(url, hello, agent, listen = () => {}) {
  const socket = new WebSocket(url)
  const send = (m) => socket.send(JSON.stringify(m))
  socket.onopen = () => send(hello)
  socket.onmessage = ({ data }) => {
    const msg = JSON.parse(data)
    listen(msg)
    if (msg.type === 'turn' && socket.readyState === WebSocket.OPEN) {
      const action = agent.decide(msg.state, msg.legalActions)
      send({ type: 'order', tick: msg.state.tick, action })
    }
  }
  socket.onclose = () => listen({ type: 'offline' })
  socket.onerror = () => listen({ type: 'network' })
  return socket
}
