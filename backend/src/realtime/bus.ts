import { EventEmitter } from 'node:events';

/** Anwendungsinterner Ereignisbus (Service-Schicht -> Socket.IO), vermeidet zyklische Imports. */
export const bus = new EventEmitter<{
  worldUpdated: [worldId: string];
  worldEvent: [worldId: string, event: { id: string; gameDay: number; type: string; message: string; createdAt: string }];
  userKicked: [worldId: string, userId: string];
  userBanned: [userId: string];
}>();
