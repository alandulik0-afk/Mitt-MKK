import type { Timestamp } from 'firebase/firestore';

export type LanguageCode = 'sv' | 'pl' | 'en';
export type ThemeMode = 'dark' | 'light';

export type AppRoute =
  | 'home'
  | 'bank'
  | 'marsvinspay'
  | 'nfc'
  | 'swish'
  | 'business'
  | 'police'
  | 'emergency112'
  | 'tax'
  | 'insurance'
  | 'jobs'
  | 'alert'
  | 'news'
  | 'store'
  | 'chat'
  | 'membership'
  | 'calendar'
  | 'notifications'
  | 'profile'
  | 'family'
  | 'settings'
  | 'admin';

export type HomeWidgetId =
  | 'balance'
  | 'quickApps'
  | 'alerts'
  | 'transactions'
  | 'messages'
  | 'news'
  | 'overview';

export const DEFAULT_HOME_WIDGETS: HomeWidgetId[] = [
  'balance',
  'alerts',
  'quickApps',
  'transactions',
  'news',
  'messages',
  'overview',
];

export const ADMIN_EMAIL = 'yt.alan@outlook.com';

export interface UserPublic {
  uid: string;
  username: string;
  displayName: string;
  mkkNumber: string;
  avatarColor: string;
  membershipTier: 'standard' | 'silver' | 'guld';
  suspended: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserPrivate {
  uid: string;
  email: string;
  phone: string;
  address: string;
  language: LanguageCode;
  theme: ThemeMode;
  notificationsEnabled: boolean;
  largeText: boolean;
  privacyDiscoverable: boolean;
  homeWidgets: HomeWidgetId[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserSession {
  id: string;
  ownerId: string;
  deviceLabel: string;
  platform: string;
  status: 'active' | 'revoked';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StaffRole {
  id: string;
  uid: string;
  department: 'police' | 'tax' | 'insurance' | 'editor' | 'store' | 'alerts' | 'super';
  title: string;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MkpAccount {
  id: string;
  ownerId: string;
  businessId: string;
  accountNumber: string;
  accountName: string;
  accountType: 'personal' | 'savings' | 'business' | 'cash';
  currency: 'MKP';
  balance: number;
  status: 'active' | 'frozen' | 'closed';
  b500?: number;
  b200?: number;
  b100?: number;
  b50?: number;
  b20?: number;
  b10?: number;
  b5?: number;
  b1?: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const CASH_DENOMINATIONS = [
  { key: 'b500', value: 500, label: '500 MKP' },
  { key: 'b200', value: 200, label: '200 MKP' },
  { key: 'b100', value: 100, label: '100 MKP' },
  { key: 'b50', value: 50, label: '50 MKP' },
  { key: 'b20', value: 20, label: '20 MKP' },
  { key: 'b10', value: 10, label: '10 MKP' },
  { key: 'b5', value: 5, label: '5 MKP' },
  { key: 'b1', value: 1, label: '1 MKP' },
] as const;

export interface MkpCard {
  id: string;
  ownerId: string;
  accountId: string;
  cardLabel: string;
  cardType: 'digital' | 'physical_nfc' | 'business';
  last4: string;
  maskedNumber: string;
  nfcTokenId: string;
  chipDesign: 'midnight' | 'sapphire' | 'obsidian';
  expiry: string;
  contactlessEnabled: boolean;
  dailyLimit: number;
  status: 'active' | 'frozen' | 'blocked';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MkpTransaction {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  fromOwnerId: string;
  toOwnerId: string;
  fromLabel: string;
  toLabel: string;
  amount: number;
  channel: 'bank' | 'swish' | 'nfc' | 'qr' | 'cash' | 'atm' | 'store' | 'tax' | 'refund' | 'deposit' | 'withdraw';
  reference: string;
  note: string;
  receiptHash: string;
  idempotencyKey: string;
  status: 'completed' | 'refunded';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Business {
  id: string;
  ownerId: string;
  name: string;
  orgNumber: string;
  category: string;
  description: string;
  accountId: string;
  taxStatus: 'pending' | 'registered' | 'exempt';
  status: 'active' | 'pending' | 'suspended';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BusinessStaff {
  id: string;
  businessId: string;
  memberName: string;
  username: string;
  role: 'owner' | 'manager' | 'cashier';
  canRefund: boolean;
  canManageTerminal: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Terminal {
  id: string;
  businessId: string;
  ownerId: string;
  name: string;
  terminalCode: string;
  mode: 'nfc' | 'qr' | 'card' | 'cash';
  status: 'active' | 'offline';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PoliceReport {
  id: string;
  reporterId: string;
  reporterName: string;
  caseNumber: string;
  category: string;
  title: string;
  description: string;
  location: string;
  incidentDate: string;
  status: 'received' | 'investigating' | 'resolved' | 'closed';
  officerNotes: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TaxRecord {
  id: string;
  ownerId: string;
  businessId: string;
  recordType: 'personal' | 'business' | 'payment';
  year: number;
  grossIncome: number;
  deductions: number;
  municipalTax: number;
  stateTax: number;
  employerFee: number;
  totalTax: number;
  netIncome: number;
  status: 'calculated' | 'submitted' | 'paid';
  txId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InsuranceCase {
  id: string;
  ownerId: string;
  ownerName: string;
  caseType: 'sick_leave' | 'vab' | 'application';
  title: string;
  description: string;
  startDate: string;
  endDate: string;
  childName: string;
  attachmentName: string;
  status: 'submitted' | 'reviewing' | 'approved' | 'rejected';
  decisionNote: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MkkAlert {
  id: string;
  authorId: string;
  authorName: string;
  title: string;
  message: string;
  category: 'security' | 'weather' | 'service' | 'community' | 'info';
  priority: 'low' | 'normal' | 'high' | 'critical';
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface NewsArticle {
  id: string;
  authorId: string;
  authorName: string;
  title: string;
  summary: string;
  body: string;
  category: 'kommun' | 'ekonomi' | 'sakerhet' | 'foretag' | 'kultur';
  imageUrl: string;
  important: boolean;
  published: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StoreProduct {
  id: string;
  sellerId: string;
  name: string;
  description: string;
  category: 'klader' | 'hem' | 'accessoarer' | 'kontor' | 'digitalt';
  priceMkp: number;
  stock: number;
  imageUrl: string;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StoreOrder {
  id: string;
  buyerId: string;
  buyerName: string;
  itemsCount: number;
  summary: string;
  totalMkp: number;
  txId: string;
  status: 'paid' | 'packed' | 'shipped' | 'delivered' | 'refunded';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ChatThread {
  id: string;
  creatorId: string;
  title: string;
  chatType: 'private' | 'group';
  participantIds: string[];
  lastMessage: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  kind: 'text' | 'image' | 'voice' | 'call';
  text: string;
  durationSec: number;
  createdAt?: Timestamp;
}

export interface CallLog {
  id: string;
  ownerId: string;
  calleeName: string;
  callType: 'voice' | 'video';
  direction: 'outgoing' | 'incoming';
  durationSec: number;
  status: 'completed' | 'missed';
  createdAt?: Timestamp;
}

export interface Membership {
  id: string;
  ownerId: string;
  memberNumber: string;
  tier: 'standard' | 'silver' | 'guld';
  points: number;
  discountPercent: number;
  status: 'active' | 'paused';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CalendarEvent {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  scope: 'personal' | 'community' | 'business' | 'member';
  eventDate: string;
  eventTime: string;
  location: string;
  reminderMinutes: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MkkNotification {
  id: string;
  ownerId: string;
  category: 'chat' | 'mkp' | 'alert' | 'business' | 'store' | 'calendar' | 'system';
  title: string;
  body: string;
  read: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type LicenseType = 'none' | 'a_traktor' | 'moped_klass_2' | 'b_kort' | 'am';

export interface ChildAccount {
  id: string;
  ownerId: string;
  parentName: string;
  guardian1Name?: string;
  guardian1Phone?: string;
  guardian2Name?: string;
  guardian2Phone?: string;
  birthYear?: number;
  idCardNumber?: string;
  idCardActive?: boolean;
  licenseType?: LicenseType;
  licenseNumber?: string;
  cardLast4?: string;
  cardMaskedNumber?: string;
  cardStatus?: 'active' | 'frozen';
  childCode: string;
  displayName: string;
  ageGroup: 'child' | 'youth';
  phone: string;
  pinHash: string;
  pinSalt: string;
  mkkCodeHash: string;
  mkkCodeSalt: string;
  balance: number;
  weeklyAllowance: number;
  spendingLimit: number;
  status: 'active' | 'paused';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DriverLicenseRecord {
  ownerId: string;
  fullName: string;
  birthYear: number;
  idCardNumber: string;
  idCardActive: boolean;
  licenseType: LicenseType;
  licenseNumber: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MkkCodeRecord {
  ownerId: string;
  codeHash: string;
  codeSalt: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ChildSession {
  token: string;
  childId: string;
  childCode: string;
  displayName: string;
  parentName: string;
  guardian1Name: string;
  guardian1Phone: string;
  guardian2Name: string;
  guardian2Phone: string;
  birthYear: number;
  idCardNumber: string;
  idCardActive: boolean;
  licenseType: LicenseType;
  licenseNumber: string;
  cardLast4: string;
  cardMaskedNumber: string;
  cardStatus: 'active' | 'frozen';
  ageGroup: 'child' | 'youth';
  balance: number;
  weeklyAllowance: number;
  spendingLimit: number;
  hasMkkCode: boolean;
}

export interface CodeSessionSnapshot {
  phone: string;
  membershipTier: string;
  memberNumber: string;
  totalBalance: number;
  accounts: { name: string; accountNumber: string; accountType: string; balance: number; status: string }[];
  cards: { cardLabel: string; maskedNumber: string; last4: string; status: string }[];
  children: { displayName: string; childCode: string; balance: number; idCardActive: boolean; licenseType: string }[];
  policeReports?: { id: string; title: string; description: string; category: string; status: string; createdAt: string }[];
  insuranceCases?: { id: string; title: string; caseType: string; description: string; status: string; createdAt: string }[];
  events?: { id: string; title: string; eventDate: string; eventTime: string; location: string }[];
  transactions?: {
    id: string;
    fromLabel: string;
    toLabel: string;
    amount: number;
    channel: string;
    note: string;
    receiptHash: string;
    createdAt: string;
  }[];
}

export interface CodeSession {
  token: string;
  uid: string;
  displayName: string;
  email: string;
  mkkNumber: string;
  snapshot: CodeSessionSnapshot;
}

export interface JobApplication {
  id: string;
  caseNumber: string;
  ownerId: string;
  applicantName: string;
  email: string;
  phone: string;
  department: string;
  position: string;
  experience: string;
  motivation: string;
  status: 'submitted' | 'reviewing' | 'approved' | 'rejected';
  reviewerNote: string;
  createdAt: string;
}

export const GENERATED_IMAGES = {
  bankHero: '/src/assets/images/mkk_bank_hero_1798727946829.jpg',
  newsCivic: '/src/assets/images/mkk_news_civic_1798727947042.jpg',
  storeHoodie: '/src/assets/images/mkk_store_hoodie_1798727947281.jpg',
  storeMug: '/src/assets/images/mkk_store_mug_1798727948405.jpg',
  storeBackpack: '/src/assets/images/mkk_store_backpack_1798727951694.jpg',
} as const;
