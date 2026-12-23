/** Row shapes returned by the Boss REST API (toConversationItem / toMessageItem in the desktop app). */

export interface Account {
  zalo_id: string;
  full_name: string;
  avatar_url: string;
  phone?: string;
  listener_active?: number;
}

export interface Conversation {
  contact_id: string;
  owner_zalo_id: string;
  display_name: string;
  alias?: string;
  avatar_url: string;
  last_message: string;
  last_message_time: number;
  last_message_type?: string;
  unread_count: number;
  contact_type: string | number;
  is_group?: number;
  is_muted?: number;
}

export interface Message {
  msg_id: string;
  cli_msg_id?: string;
  thread_id: string;
  owner_zalo_id: string;
  msg_type: string;
  content: string;
  timestamp: number;
  is_sent: number;
  is_self?: number;
  is_recalled: number;
  sender_id: string;
  sender_name: string;
  attachments?: string | null;
  local_paths?: string | null;
  quote_data?: string | null;
  /** JSON: { total, emoji: { "😆": { total, users } }, lastByUser } */
  reactions?: string | null;
  thread_type?: number;
  /** Shown while sending (not from the Boss yet). */
  pending?: boolean;
  failed?: boolean;
}

export interface ChatFolder {
  id: number;
  name: string;
  emoji?: string;
  muted?: number;
}

export interface ChatFolderThread {
  folder_id: number;
  owner_zalo_id: string;
  thread_id: string;
}

export function isGroup(c: Pick<Conversation, 'contact_type' | 'is_group'>): boolean {
  return c.contact_type === 'group' || c.contact_type === 1 || c.is_group === 1;
}
