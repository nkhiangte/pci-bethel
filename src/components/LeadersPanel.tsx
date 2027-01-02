import React, { useState, useRef, useEffect } from 'react';
import { Users, PlusCircle, Edit, Trash, Loader, Camera, Download, Upload, X, RefreshCw, Calendar, AlertTriangle, CheckCircle2 } from 'lucide-react';
import ProtectedContact from './ProtectedContact';
import { CommitteeMember, CommitteeImage } from '../types';
import { db, storage } from '../services/firebase';
import * as XLSX from 'xlsx';
import { FellowshipRolloverModal } from './FellowshipRolloverModal';
import {
  applyMinistry2027RolloverFromAnnouncement,
  fetchMinistryDataForYear,
  getAvailableMinistryYears,
  isKohhranHmeichhiaStillOn2026
} from '../utils/fellowshipRollover';

interface LeadersPanelProps {
  ministryId: string;
  isAdmin: boolean;
  members: CommitteeMember[];
  leadersImages?: CommitteeImage[];
  onUpdate: () => void;
}

const LeadersPanel: React.FC<LeadersPanelProps> = ({ ministryId, isAdmin, members, leadersImages = [], onUpdate }) => {
  const [loading, setLoading] = useState(false);
  const [selectedYear, setSelectedYear] = useState<string>('2027');
  const [availableYears, setAvailableYears] = useState<string[]>(['2027', '2026']);
  const [currentMembers, setCurrentMembers] = useState<CommitteeMember[]>(members);
  const [currentImages, setCurrentImages] = useState<CommitteeImage[]>(leadersImages);
  const [isYearLoading, setIsYearLoading] = useState(false);

  const [isMemberModalOpen, setIsMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<CommitteeMember | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [isImageModalOpen, setIsImageModalOpen] = useState(false);
  const [editingImage, setEditingImage] = useState<CommitteeImage | null>(null);
  const [enlargedImage, setEnlargedImage] = useState<string | null>(null);
  const [isRolloverModalOpen, setIsRolloverModalOpen] = useState(false);
  const [isFixing2027, setIsFixing2027] = useState(false);
  const [fixFeedback, setFixFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const showOutdated2026Banner =
    isAdmin &&
    ministryId === 'kpvm' &&
    selectedYear === '2027' &&
    !isYearLoading &&
    isKohhranHmeichhiaStillOn2026(currentMembers);

  const handleFix2027Roster = async () => {
    setIsFixing2027(true);
    setFixFeedback(null);
    try {
      const result = await applyMinistry2027RolloverFromAnnouncement({
        ministryId: ministryId === 'kpvm' ? 'kpvm' : 'pavlai',
        currentMembers,
        currentImages
      });
      setCurrentMembers(result.members);
      setFixFeedback({
        type: 'success',
        message: `Updated to 2027 roster (${result.members.length} members, ${result.retainedCount} photos/phones retained). 2026 list is preserved under year 2026.`
      });
      onUpdate();
    } catch (err: any) {
      console.error('Failed to apply 2027 roster:', err);
      setFixFeedback({
        type: 'error',
        message: err?.message || 'Failed to update 2027 roster. Please make sure you are signed in as Admin.'
      });
    } finally {
      setIsFixing2027(false);
    }
  };

  // Discover all available years for this ministry
  useEffect(() => {
    let isMounted = true;
    const initYears = async () => {
      const years = await getAvailableMinistryYears(ministryId);
      if (isMounted && years.length > 0) {
        setAvailableYears(years);
        const targetYear = years.includes('2027') ? '2027' : years[0];
        setSelectedYear(targetYear);
      }
    };
    initYears();
    return () => { isMounted = false; };
  }, [ministryId]);

  // Sync state when parent passes updated props for the active year (2027)
  useEffect(() => {
    if (selectedYear === '2027') {
      setCurrentMembers(members);
      setCurrentImages(leadersImages);
    }
  }, [members, leadersImages, selectedYear]);

  // Switch between years
  const handleYearChange = async (year: string) => {
    setSelectedYear(year);
    setIsYearLoading(true);
    try {
      if (year === '2027') {
        setCurrentMembers(members);
        setCurrentImages(leadersImages);
      } else {
        const data = await fetchMinistryDataForYear(ministryId, year);
        if (data) {
          setCurrentMembers(data.members || []);
          setCurrentImages(data.leadersImages || []);
        } else {
          setCurrentMembers([]);
          setCurrentImages([]);
        }
      }
    } catch (err) {
      console.error("Error switching year:", err);
    } finally {
      setIsYearLoading(false);
    }
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !ministryId || !editingMember) return;
    setLoading(true);
    try {
      let imageUrl = editingMember.imageUrl;
      if (imageFile) {
        const storageRef = storage.ref(`ministry_leaders/${ministryId}_${Date.now()}`);
        await storageRef.put(imageFile);
        imageUrl = await storageRef.getDownloadURL();
      }

      const ministryRef = db.collection('ministries').doc(ministryId);
      const memberData = { ...editingMember, imageUrl };

      if (selectedYear === '2027') {
        const doc = await ministryRef.get();
        let activeMembers = (doc.data() as any)?.members || [];
        if (editingMember.id) {
          activeMembers = activeMembers.map((m: any) => m.id === editingMember.id ? memberData : m);
        } else {
          activeMembers.push({ ...memberData, id: Date.now().toString() });
        }
        await ministryRef.update({ 
          members: activeMembers,
          [`yearlyData.2027.members`]: activeMembers
        });
        setCurrentMembers(activeMembers);
        onUpdate();
      } else {
        let updatedYearMembers = [...currentMembers];
        if (editingMember.id) {
          updatedYearMembers = updatedYearMembers.map((m: any) => m.id === editingMember.id ? memberData : m);
        } else {
          updatedYearMembers.push({ ...memberData, id: Date.now().toString() });
        }
        await ministryRef.update({
          [`yearlyData.${selectedYear}.members`]: updatedYearMembers,
          [`yearlyData.${selectedYear}.leadersImages`]: currentImages
        });
        setCurrentMembers(updatedYearMembers);
      }

      setIsMemberModalOpen(false);
      setImageFile(null);
    } catch (error) { console.error("Error saving member:", error); }
    setLoading(false);
  };

  const handleSaveImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !ministryId || !editingImage) return;
    setLoading(true);
    try {
      let imageUrl = editingImage.url;
      if (imageFile) {
        const storageRef = storage.ref(`ministry_leaders_images/${ministryId}_${Date.now()}`);
        await storageRef.put(imageFile);
        imageUrl = await storageRef.getDownloadURL();
      }

      const ministryRef = db.collection('ministries').doc(ministryId);
      const imageData = { ...editingImage, url: imageUrl, uploadedAt: new Date().toISOString() };

      if (selectedYear === '2027') {
        const doc = await ministryRef.get();
        let activeImages = (doc.data() as any)?.leadersImages || [];
        if (editingImage.id) {
          activeImages = activeImages.map((img: any) => img.id === editingImage.id ? imageData : img);
        } else {
          activeImages.push({ ...imageData, id: Date.now().toString() });
        }
        await ministryRef.update({ 
          leadersImages: activeImages,
          [`yearlyData.2027.leadersImages`]: activeImages
        });
        setCurrentImages(activeImages);
        onUpdate();
      } else {
        let updatedYearImages = [...currentImages];
        if (editingImage.id) {
          updatedYearImages = updatedYearImages.map((img: any) => img.id === editingImage.id ? imageData : img);
        } else {
          updatedYearImages.push({ ...imageData, id: Date.now().toString() });
        }
        await ministryRef.update({
          [`yearlyData.${selectedYear}.leadersImages`]: updatedYearImages,
          [`yearlyData.${selectedYear}.members`]: currentMembers
        });
        setCurrentImages(updatedYearImages);
      }

      setIsImageModalOpen(false);
      setEditingImage(null);
      setImageFile(null);
    } catch (error) { console.error("Error saving image:", error); }
    setLoading(false);
  };

  const handleDeleteMember = async (memberId: string) => {
    if (!db || !ministryId || !window.confirm("Are you sure you want to delete this leader?")) return;
    try {
      const ministryRef = db.collection('ministries').doc(ministryId);
      if (selectedYear === '2027') {
        const doc = await ministryRef.get();
        const activeMembers = ((doc.data() as any)?.members || []).filter((m: any) => m.id !== memberId);
        await ministryRef.update({ 
          members: activeMembers,
          [`yearlyData.2027.members`]: activeMembers
        });
        setCurrentMembers(activeMembers);
        onUpdate();
      } else {
        const updatedYearMembers = currentMembers.filter((m: any) => m.id !== memberId);
        await ministryRef.update({
          [`yearlyData.${selectedYear}.members`]: updatedYearMembers
        });
        setCurrentMembers(updatedYearMembers);
      }
    } catch (error) { console.error("Error deleting member:", error); }
  };

  const handleDeleteImage = async (imageId: string) => {
    if (!db || !ministryId || !window.confirm("Are you sure you want to delete this image?")) return;
    try {
      const ministryRef = db.collection('ministries').doc(ministryId);
      if (selectedYear === '2027') {
        const doc = await ministryRef.get();
        const activeImages = ((doc.data() as any)?.leadersImages || []).filter((img: any) => img.id !== imageId);
        await ministryRef.update({ 
          leadersImages: activeImages,
          [`yearlyData.2027.leadersImages`]: activeImages
        });
        setCurrentImages(activeImages);
        onUpdate();
      } else {
        const updatedYearImages = currentImages.filter((img: any) => img.id !== imageId);
        await ministryRef.update({
          [`yearlyData.${selectedYear}.leadersImages`]: updatedYearImages
        });
        setCurrentImages(updatedYearImages);
      }
    } catch (error) { console.error("Error deleting image:", error); }
  };

  const handleDownloadExcel = () => {
    if (!currentMembers || currentMembers.length === 0) return;
    
    const excelData = [
      ['Name', 'Designation', 'Phone Number'],
      ...currentMembers.map(m => [m.name, m.role, m.phone || ''])
    ];

    const worksheet = XLSX.utils.aoa_to_sheet(excelData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, `Leaders ${selectedYear}`);
    XLSX.writeFile(workbook, `${ministryId.toUpperCase()}_Leaders_List_${selectedYear}.xlsx`);
  };

  const handleDownloadTemplate = () => {
    const template = [
      { Name: '', Designation: '', Phone: '' }
    ];
    const worksheet = XLSX.utils.json_to_sheet(template);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Template');
    XLSX.writeFile(workbook, 'Leaders_Template.xlsx');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !db || !ministryId) return;
    setLoading(true);
    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data, { type: 'array' });
      const worksheet = workbook.Sheets[workbook.SheetNames[0]];
      const jsonData = XLSX.utils.sheet_to_json(worksheet) as any[];

      const newMembers = jsonData.map(row => ({
        id: Date.now().toString() + Math.random(),
        name: row.Name || '',
        role: row.Designation || '',
        phone: row.Phone ? String(row.Phone) : ''
      }));

      const ministryRef = db.collection('ministries').doc(ministryId);
      if (selectedYear === '2027') {
        const doc = await ministryRef.get();
        const activeMembers = (doc.data() as any)?.members || [];
        const merged = [...activeMembers, ...newMembers];
        await ministryRef.update({ 
          members: merged,
          [`yearlyData.2027.members`]: merged
        });
        setCurrentMembers(merged);
        onUpdate();
      } else {
        const merged = [...currentMembers, ...newMembers];
        await ministryRef.update({
          [`yearlyData.${selectedYear}.members`]: merged
        });
        setCurrentMembers(merged);
      }
    } catch (error) { console.error("Error importing members:", error); }
    setLoading(false);
  };

  return (
    <div className="bg-white p-6 rounded-xl shadow-sm space-y-8">
      {/* Leaders Images Section */}
      <div>
        <div className="flex flex-wrap justify-between items-center mb-4 gap-3">
          <div className="flex items-center gap-3">
            <h3 className="text-xl font-bold text-slate-800">Hruaitute Photo</h3>
            {availableYears.length > 1 && (
              <div className="flex items-center gap-1.5 bg-slate-100 px-2.5 py-1 rounded-lg">
                <Calendar size={13} className="text-slate-500" />
                <select
                  value={selectedYear}
                  onChange={(e) => handleYearChange(e.target.value)}
                  className="bg-transparent text-xs font-bold text-slate-700 outline-none cursor-pointer"
                >
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          {isAdmin && (
            <button 
              onClick={() => { setEditingImage({ id: '', url: '', uploadedAt: '' }); setIsImageModalOpen(true); setImageFile(null); }}
              className="flex items-center gap-2 px-4 py-2 bg-church-600 text-white rounded-xl hover:bg-church-700 transition-all font-bold text-sm"
            >
              <PlusCircle size={18} /> Add Photo
            </button>
          )}
        </div>
        
        {isYearLoading ? (
          <div className="flex items-center justify-center py-10">
            <Loader className="animate-spin text-church-600" size={24} />
          </div>
        ) : currentImages.length === 0 ? (
          <div className="p-6 border border-dashed border-slate-200 rounded-xl text-center text-slate-400 text-sm italic">
            No photo uploaded for {selectedYear}.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {currentImages.map((img) => (
              <div key={img.id} className="relative group border rounded-xl overflow-hidden aspect-square">
                <img src={img.url} alt="Leader" className="w-full h-full object-cover cursor-pointer" onClick={() => setEnlargedImage(img.url)} />
                {isAdmin && (
                  <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button onClick={() => handleDeleteImage(img.id)} className="p-1.5 bg-red-500 text-white rounded-lg"><Trash size={14} /></button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Member List Section */}
      <div>
        <div className="flex flex-wrap justify-between items-center mb-6 gap-3">
          <div className="flex items-center gap-2">
            <h3 className="text-xl font-bold text-slate-800">Hruaitute List</h3>
            <span className="text-xs font-bold text-church-600 bg-church-50 border border-church-100 px-2.5 py-0.5 rounded-full">
              {selectedYear}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button 
              onClick={handleDownloadExcel} 
              className="flex items-center gap-2 px-4 py-2 bg-emerald-50 text-emerald-700 rounded-xl hover:bg-emerald-100 transition-all border border-emerald-100 font-bold text-sm"
              title="Download Excel List"
            >
              <Download size={18} /> Excel
            </button>
            {isAdmin && (
              <>
                <button onClick={handleDownloadTemplate} className="flex items-center gap-2 px-4 py-2 bg-slate-100 text-slate-700 rounded-xl hover:bg-slate-200 transition-all font-bold text-sm">
                  <Download size={18} /> Template
                </button>
                <button onClick={() => fileInputRef.current?.click()} className="flex items-center gap-2 px-4 py-2 bg-slate-100 text-slate-700 rounded-xl hover:bg-slate-200 transition-all font-bold text-sm">
                  <Upload size={18} /> Import
                </button>
                <input type="file" ref={fileInputRef} onChange={handleImport} accept=".xlsx, .xls" className="hidden" />
                <button 
                  onClick={() => { setEditingMember({ name: '', role: '', phone: '', imageUrl: '' }); setIsMemberModalOpen(true); setImageFile(null); }}
                  className="flex items-center gap-2 px-4 py-2 bg-church-600 text-white rounded-xl hover:bg-church-700 transition-all font-bold text-sm"
                >
                  <PlusCircle size={18} /> Add Leader
                </button>
                <button 
                  onClick={() => setIsRolloverModalOpen(true)}
                  className="flex items-center gap-2 px-4 py-2 bg-purple-600 text-white rounded-xl hover:bg-purple-700 transition-all font-bold text-sm shadow-sm"
                  title="Archive 2026 and Rollover to New Year"
                >
                  <RefreshCw size={16} /> Year-End Rollover
                </button>
              </>
            )}
          </div>
        </div>

        {showOutdated2026Banner && (
          <div className="mb-6 p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="text-amber-600 shrink-0 mt-0.5" size={20} />
              <div>
                <p className="text-sm font-bold text-amber-900">
                  2027 list is still showing the 2026 leaders (Chairman: Pi R Ramengzuali)
                </p>
                <p className="text-xs text-amber-800 mt-0.5">
                  Click the button to preserve 2026 and apply the 2027 Kohhran Hmeichhia list (Chairman: Pi C Chawngpuii) with all matching photos and phone numbers retained.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleFix2027Roster}
              disabled={isFixing2027}
              className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold rounded-xl shadow-sm transition disabled:opacity-60"
            >
              {isFixing2027 ? <Loader size={16} className="animate-spin" /> : <RefreshCw size={16} />}
              {isFixing2027 ? 'Updating...' : 'Update to 2027 List'}
            </button>
          </div>
        )}

        {fixFeedback && (
          <div
            className={`mb-6 p-3.5 rounded-xl border text-sm flex items-center gap-2.5 ${
              fixFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {fixFeedback.type === 'success' ? (
              <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle size={18} className="shrink-0 text-red-600" />
            )}
            <span>{fixFeedback.message}</span>
          </div>
        )}

        {isYearLoading ? (
          <div className="flex items-center justify-center py-10">
            <Loader className="animate-spin text-church-600" size={24} />
          </div>
        ) : !currentMembers || currentMembers.length === 0 ? (
          <p className="text-slate-500 text-center py-8">No leaders added yet for {selectedYear}.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {currentMembers.map((member) => (
              <div key={member.id} className="bg-slate-50 rounded-xl p-4 border border-slate-100 flex items-start gap-4 relative group">
                <div className="w-16 h-16 rounded-full bg-slate-200 overflow-hidden flex-shrink-0">
                  {member.imageUrl ? (
                    <img src={member.imageUrl} alt={member.name} className="w-full h-full object-cover" />
                  ) : (
                    <Users className="w-full h-full p-4 text-slate-400" />
                  )}
                </div>
                <div className="flex-grow">
                  <h4 className="font-bold text-slate-800 text-lg">{member.name}</h4>
                  <p className="text-church-600 font-medium text-sm mb-2">{member.role}</p>
                  
                  {member.phone && (
                    <div className="flex items-center gap-2">
                      <span className="text-slate-600 text-sm font-medium">{member.phone}</span>
                      <ProtectedContact 
                        phone={member.phone} 
                        name={member.name} 
                        variant="icon-only" 
                      />
                    </div>
                  )}
                </div>
                
                {isAdmin && (
                  <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button onClick={() => { setEditingMember(member); setIsMemberModalOpen(true); setImageFile(null); }} className="p-1.5 bg-white text-church-600 shadow-sm border border-slate-200 hover:bg-church-50 rounded-lg"><Edit size={14} /></button>
                    <button onClick={() => handleDeleteMember(member.id!)} className="p-1.5 bg-white text-red-500 shadow-sm border border-slate-200 hover:bg-red-50 rounded-lg"><Trash size={14} /></button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Member Modal */}
      {isMemberModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6">
            <h3 className="text-xl font-bold mb-4">{editingMember?.id ? `Edit Leader (${selectedYear})` : `Add Leader (${selectedYear})`}</h3>
            <form onSubmit={handleSaveMember} className="space-y-4">
              <div className="flex flex-col items-center mb-4">
                <div className="w-24 h-24 rounded-full bg-slate-100 border-2 border-dashed border-slate-300 flex items-center justify-center overflow-hidden relative group cursor-pointer">
                  {imageFile ? (
                    <img src={URL.createObjectURL(imageFile)} alt="Preview" className="w-full h-full object-cover" />
                  ) : editingMember?.imageUrl ? (
                    <img src={editingMember.imageUrl} alt="Current" className="w-full h-full object-cover" />
                  ) : (
                    <Camera className="text-slate-400" size={32} />
                  )}
                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <Upload className="text-white" size={24} />
                  </div>
                  <input 
                    type="file" 
                    accept="image/*" 
                    className="absolute inset-0 opacity-0 cursor-pointer"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        setImageFile(e.target.files[0]);
                      }
                    }}
                  />
                </div>
                <span className="text-xs text-slate-500 mt-2">Upload Profile Picture</span>
              </div>
              <input required className="w-full border rounded-xl p-3" placeholder="Name" value={editingMember?.name || ''} onChange={e => setEditingMember({...editingMember!, name: e.target.value})} />
              <input required className="w-full border rounded-xl p-3" placeholder="Designation" value={editingMember?.role || ''} onChange={e => setEditingMember({...editingMember!, role: e.target.value})} />
              <input className="w-full border rounded-xl p-3" placeholder="Phone" value={editingMember?.phone || ''} onChange={e => setEditingMember({...editingMember!, phone: e.target.value})} />
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1 uppercase tracking-wider">Or paste Image URL</label>
                <input className="w-full border rounded-xl p-3 text-sm" placeholder="https://..." value={editingMember?.imageUrl || ''} onChange={e => setEditingMember({...editingMember!, imageUrl: e.target.value})} />
              </div>
              <div className="flex justify-end gap-3">
                <button type="button" onClick={() => { setIsMemberModalOpen(false); setImageFile(null); }} className="px-4 py-2 text-slate-600">Cancel</button>
                <button type="submit" disabled={loading} className="px-6 py-2 bg-church-600 text-white rounded-xl">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Image Modal */}
      {isImageModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6">
            <h3 className="text-xl font-bold mb-4">Add Photo ({selectedYear})</h3>
            <form onSubmit={handleSaveImage} className="space-y-4">
              <input className="w-full border rounded-xl p-3" placeholder="Image URL" value={editingImage?.url || ''} onChange={e => setEditingImage({...editingImage!, url: e.target.value})} />
              <div className="flex items-center gap-2">
                <input type="file" accept="image/*" onChange={e => setImageFile(e.target.files?.[0] || null)} />
                <Camera size={20} className="text-slate-400" />
              </div>
              <div className="flex justify-end gap-3">
                <button type="button" onClick={() => { setIsImageModalOpen(false); setImageFile(null); }} className="px-4 py-2 text-slate-600">Cancel</button>
                <button type="submit" disabled={loading} className="px-6 py-2 bg-church-600 text-white rounded-xl">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Enlarged Image Modal */}
      {enlargedImage && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4" onClick={() => setEnlargedImage(null)}>
          <img src={enlargedImage} alt="Enlarged" className="max-w-full max-h-full object-contain" />
          <button onClick={() => setEnlargedImage(null)} className="absolute top-4 right-4 text-white"><X size={32} /></button>
        </div>
      )}

      {/* Fellowship Year-End Rollover Modal */}
      <FellowshipRolloverModal
        isOpen={isRolloverModalOpen}
        onClose={() => setIsRolloverModalOpen(false)}
        defaultFellowshipId={ministryId === 'kpvm' ? 'kpvm' : 'pavlai'}
        onComplete={onUpdate}
      />
    </div>
  );
};

export default LeadersPanel;
