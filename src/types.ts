
export type Language = 'en' | 'mizo';

export enum View {
  Home = 'Home',
  About = 'About',
  Events = 'Events',
  Sermons = 'Sermons',
  Ministries = 'Ministries',
  Contact = 'Contact'
}

export interface Announcement {
  id: string;
  title: string;
  date: string;
  category: string;
  content: string;
  imageUrl?: string;
  imageUrls?: string[];
  imageCaptions?: string[];
  videoUrl?: string;
  videoUrls?: string[];
}

export interface Event {
  id?: string;
  title: string;
  date: string;
  time: string;
  location?: string;
  description?: string;
  type?: string;
  isCancelled?: boolean;
  isRecurringTemplate?: boolean;
  isBeihrual?: boolean;
  holidayType?: 'christmas' | 'newYear';
  dayOfWeek?: number;
  program?: {
    hruaitu?: string;
    tantu?: string;
    thuhriltu?: string;
    thupui?: string;
    thupuiHawngtu?: string;
    specialItems?: string;
    [key: string]: string | undefined;
  };
}

export interface Sermon {
  id: string;
  title: string;
  date: string;
  preacher: string;
  scripture: string;
  description: string;
  audioUrl?: string;
  videoUrl?: string;
}

export interface Ministry {
  id: string;
  name: string;
  acronym?: string;
  description: string;
  leader: string;
  schedule: string;
  image: string;
  logoUrl?: string;
  leadersImages?: CommitteeImage[];
}

export interface Staff {
  id: string;
  name: string;
  role: string;
  imageUrl: string;
  period?: string;
  description?: string;
  order?: number;
  biography?: string;
  imagePositionX?: number;
  imagePositionY?: number;
  imageScale?: number;
  qualification?: string;
  probationTenure?: string;
  phoneNumber?: string;
  previousBials?: { field: string; period: string }[];
}

export interface ProgramField {
  id: string;
  label: string;
  value: string;
}

export interface WeeklyDuty {
  id: string;
  month: string;
  thawhlawmChiartute: string[];
  buhfaithamHralhtute: string[];
  ushers: string[];
  weekRange: string;
  zaiHruaitu: string;
  pianoTumtu: string;
  hlaHriltu: string;
  lightAndSoundDuty: string;
  pangparKhawitu: string;
  serviceTimes: {
    sundaySchool: string;
    morning: string;
    evening: string;
  };
  serviceTitles: {
    sundaySchool: string;
    morning: string;
    evening: string;
  };
  servicePrograms: {
    sundaySchool: ProgramField[];
    morning: ProgramField[];
    evening: ProgramField[];
  };
  midWeek: {
    nilai: any;
    inrinni: any;
  };
  lastCycleKey?: string;
  lastArchivedCycleKey?: string;
  updatedAt?: string;
  lastMonthlyCycleKey?: string;
  lastMonthlyArchivedCycleKey?: string;
  monthlyUpdatedAt?: string;
}

// Records
export interface BaptismRecord {
  id?: string;
  type: 'baptism';
  name: string;
  dateOfBirth: string;
  baptismDate: string;
  parents: string;
  minister: string;
}

export interface WeddingRecord {
  id?: string;
  type: 'wedding';
  groomName: string;
  brideName: string;
  weddingDate: string;
  minister: string;
}

export interface DeathRecord {
  id?: string;
  type: 'death';
  name: string;
  fatherName: string;
  age: string;
  dateOfDeath: string;
  causeOfDeath: string;
  minister: string;
}

export interface InkhawmpuiRecord {
  id?: string;
  type: 'inkhawmpui';
  eventName: string;
  year: number | string;
  theme: string;
  puipate: string;
  speakers: string;
}

export interface GospelCampingRecord {
  id?: string;
  type: 'gospelCamping';
  year: string;
  team: string;
  speaker: string;
  date: string;
}

export interface PemDawnsawnRecord {
  id?: string;
  type: 'pemDawnsawn';
  date: string;
  headOfFamily: string;
  fathersName: string;
  noOfMembers: string | number;
  previousChurch: string;
}

export interface MinutesPdf {
  id: string;
  name: string;
  url: string;
  storagePath: string;
  uploadedAt: string;
}

export interface MinutesYear {
  id: string;
  year: string;
  pdfs: MinutesPdf[];
}

export type ChurchRecord = BaptismRecord | WeddingRecord | DeathRecord | InkhawmpuiRecord | GospelCampingRecord | PemDawnsawnRecord;

export interface SundaySchoolSectionMember {
  id: string;
  name: string;
}

export interface SundaySchoolSection {
  id: string;
  name: string;
  members: SundaySchoolSectionMember[];
  order?: number;
}

export interface SundaySchoolDepartment {
  id: string;
  name: string;
  leader: string;
  asstLeader?: string;
  secretary?: string;
  asstSecretary?: string;
  zirtirtute: string[];
  description: string;
  students: number;
  ageGroup?: string;
  room?: string;
  time?: string;
  lessonNumber?: string;
  lessonDate?: string;
  lessonName?: string;
  bibleVerse?: string;
  memoryVerse?: string;
  announcements?: string;
  groupPhotoUrl?: string;
}

export interface SSReportSegment {
  zirtirtu: {
    kal: number;
    kallo: number;
  };
  zirtu: {
    kal: number;
    kallo: number;
  };
  chhimtu: number;
  thawhlawm: number;
}

export interface SSWeeklyReport {
  id?: string;
  date: string;
  naupang: SSReportSegment;
  puitling: SSReportSegment;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: string;
  isAdmin?: boolean;
  createdAt: string;
}

export interface KTPMember {
  id: string;
  name: string;
  phone?: string;
  role?: string;
  imageUrl?: string;
}

export interface KTPGroup {
  id: string;
  groupName: string;
  members: KTPMember[];
}

export interface KTPSubCommittee {
  id: string;
  name: string;
  members: KTPMember[];
}

export interface KTPHruaitute {
  year: number;
  leaders: KTPMember[];
  committeeMembers: KTPMember[];
  exOfficioMembers: KTPMember[];
  groupLeaders?: KTPGroup[];
  subCommittees?: KTPSubCommittee[];
  leadersImages?: CommitteeImage[];
}

export interface BudgetItem {
  id: string;
  item: string;
  amount: string;
}

export interface KTPBudget {
  year: number;
  income: BudgetItem[];
  expenditure: BudgetItem[];
}

export interface KTPYearlyReport {
  id: string;
  year: number;
  officeBearers: {
    role: string;
    name: string;
  }[];
  statistics: {
    // Member Inchhiarna
    mipa: number;
    hmeichhia: number;
    total: number;
    branchComtMemberZat: number;
    branchComtNeihTawhZat: number;
    kristianThalaiCopy: number;
    missionaryChawmZat: number;
    groupZat: number;
    groupBudget: number;
    groupIntihsiakna: string;
    subComtZat: number;
    // Rawngbawlna
    inhlawhHnatlangNeihZat: number;
    hlaZirZat: number;
    hlaRemZat: number;
    branchProject: string;
    missionaryChawmna: string;
    // Finance
    openingBalance: number;
    income: number;
    expenditure: number;
    totalBalance: number;
    // INKHAWM
    inkhawmPercentage: string;
    inkhawmNeihZat: number;
    inkhawmPercent: string;
    inkhawmAverage: number;
    fellowshipNeihZat: number;
    fellowshipPercent: string;
    fellowshipAverage: number;
    // Other Reports
    sumTuakDanTlangpui: string;
    missionaryChhuakTharZat: number;
    evangelismCell: string;
    bialChhungBranchIntlawhtawn: string;
    bialPawnAtangTlawhtu: string;
    bialPawnahRawngbawlna: string;
    memberThi: number;
    memberInnei: number;
    // Report Tuldang
    reportTuldang: string;
  };
  createdAt: string;
}

export interface Resource {
  id: string;
  title: string;
  category: 'Bulletin' | 'Report' | 'Form' | 'Article';
  date: string;
  downloadUrl: string;
  fileSize?: string;
}

export interface GalleryFolder {
  id: string;
  name: string;
  category: 'Committees' | 'Kohhran Chetna' | 'Kohhran Hunpui' | 'Videos' | 'Inkhawmpui';
  date: string;
  description?: string;
  parentId?: string;
}

export interface GalleryItem {
  id: string;
  title: string;
  imageUrl?: string;
  videoUrl?: string;
  driveUrl?: string;
  category: 'Committees' | 'Kohhran Chetna' | 'Kohhran Hunpui' | 'Videos' | 'Inkhawmpui' | 'Kristian Ṭhalai Pawl (KTP)';
  folderId?: string;
  date: string;
  order?: number;
}

export interface ProductionFolder {
  id: string;
  name: string;
  category: string;
  date: string;
  description?: string;
  parentId?: string;
}

export interface ProductionItem {
  id: string;
  title: string;
  type: 'image' | 'video' | 'text';
  imageUrl?: string;
  videoUrl?: string;
  content?: string;
  date: string;
  folderId?: string;
  order?: number;
}

export interface ArchiveEntry {
  id: string;
  title: string;
  date: string;
  category: string;
  subCategory?: string;
  department?: string;
  description: string;
  link: string;
  imageUrls?: string[];
  ss_year?: string;
  ss_dept_zirtirtute?: string;
  ss_dept_leader?: string;
  ss_dept_asst_leader?: string;
  ss_dept_secretary?: string;
  ss_superintendent?: string;
  ss_asstSupdt?: string;
  ss_asstSupdtNPSS?: string;
  ss_secretary?: string;
  ss_asstSecy1?: string;
  ss_asstSecy2?: string;
  ss_asstSecyNPSS1?: string;
  ss_asstSecyNPSS2?: string;
  tenureYears?: string;
}

export interface BethelFolder {
  id: string;
  name: string;
  date: string;
  description?: string;
  parentId?: string | null;
}

export interface BethelPdf {
  id: string;
  name: string;
  url: string;
  date: string;
  folderId: string;
  uploadedAt: string;
}

export interface Article {
  id: string;
  title: string;
  author: string;
  date: string;
  category: 'Article' | 'Sermon';
  content: string;
  imageUrl?: string;
  videoUrl?: string;
  views?: number;
}

export interface Missionary {
  id: string;
  name: string;
  qualification?: string;
  field?: string;
  period?: string;
  bio?: string;
  imageUrl?: string;
  serviceHistory?: ServiceHistory[];
  imagePositionX?: number;
  imagePositionY?: number;
  imageScale?: number;
}

export interface ServiceHistory {
  field: string;
  period: string;
}

export interface CommitteeMember {
  id?: string;
  name: string;
  role: string;
  phone?: string;
  imageUrl?: string;
  biography?: string;
}

export interface CommitteeImage {
  id: string;
  url: string;
  caption?: string;
  uploadedAt: string;
}

export interface CommitteeActivity {
  id: string;
  title: string;
  description: string;
  date?: string;
}

export interface CommitteeReport {
  id: string;
  name: string;
  type: 'yearly' | 'monthly';
  year: number;
  month?: number;
  fileUrl: string;
  fileType: 'pdf' | 'excel';
  uploadedAt: string;
  uploadedBy?: string;
}

export interface PropertyRecord {
  id: string;
  particulars: string;
  price: string;
  dateOfPurchase: string;
  remarks: string;
}

export interface Committee {
  id: string;
  name: string;
  icon: string;
  logoUrl?: string;
  description?: string;
  members: CommitteeMember[];
  activities?: CommitteeActivity[];
  images?: CommitteeImage[];
  reports?: CommitteeReport[];
  propertyRecords?: PropertyRecord[];
  order?: number;
}

export interface LibraryBook {
  id: string;
  accessionNo: string;
  title: string;
  author: string;
  category: string;
  isbn?: string;
  publisher?: string;
  publishedYear?: string | number;
  edition?: string;
  totalCopies: number;
  availableCopies: number;
  shelfLocation?: string;
  language?: string;
  coverUrl?: string;
  description?: string;
  status: 'available' | 'issued' | 'maintenance' | 'lost';
  qrCode?: string;
  barcode?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface LibraryMember {
  id: string;
  memberNo: string;
  name: string;
  phone: string;
  email?: string;
  address?: string;
  veng?: string;
  department?: string;
  gender?: 'male' | 'female' | 'other';
  photoUrl?: string;
  registeredDate: string;
  status: 'active' | 'suspended';
  qrCode?: string;
  activeLoansCount?: number;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface LibraryTransaction {
  id: string;
  bookId: string;
  bookTitle: string;
  accessionNo: string;
  memberId: string;
  memberName: string;
  memberNo: string;
  memberPhone: string;
  issueDate: string;
  dueDate: string;
  returnDate?: string | null;
  status: 'active' | 'returned' | 'overdue';
  issuedBy?: string;
  returnedTo?: string;
  remarks?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface LibrarySettings {
  id?: string;
  libraryName: string;
  loanDurationDays: number;
  maxBooksPerMember: number;
  allowSelfRegistration: boolean;
  finePerDay?: number;
  contactPerson?: string;
  contactPhone?: string;
  genres?: string[];
}
