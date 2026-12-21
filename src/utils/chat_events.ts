export type ChatEventData = { chatId: string; title: string; targetIdentifier: string; phone?: string };
type ChatEventCallback = (data: ChatEventData) => void;

class ChatEvents {
  private listeners: ChatEventCallback[] = [];

  subscribe(callback: ChatEventCallback) {
    this.listeners.push(callback);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== callback);
    };
  }

  emit(data: ChatEventData) {
    this.listeners.forEach((l) => l(data));
  }
}

export const chatEvents = new ChatEvents();
