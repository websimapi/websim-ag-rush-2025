export let room = null;
const presencePayload = () => ({});

export async function initNet() {
  room = new WebsimSocket();
  await room.initialize();

  room.subscribePresence(() => { /* peers updated */ });
  room.subscribeRoomState(() => { /* room items updated */ });

  room.onmessage = (event) => {
    const data = event.data;
    switch (data.type) {
      case "connected": break;
      case "disconnected": break;
      default: break;
    }
  };
}

export function syncPresence(payload) {
  if (!room) return;
  room.updatePresence(payload);
}

export function broadcastCollect(itemId) {
  if (!room) return;
  room.updateRoomState({ items: { [itemId]: null } });
  room.send({ type: "collect", id: itemId, echo: true });
}

