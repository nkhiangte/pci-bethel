import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { GalleryItem, GalleryFolder } from '../../types';
import { db, storage, handleFirestoreError, OperationType } from '../../services/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { updateShareMetaTags, DEFAULT_CHURCH_LOGO, getPublicShareUrl, getYouTubeThumbFromUrl } from '../../utils/shareUtils';
import { 
  Plus, 
  Trash2, 
  Image as ImageIcon, 
  Folder, 
  ArrowLeft, 
  Calendar, 
  Loader2,
  X,
  Save,
  ChevronRight,
  Upload,
  GripVertical,
  Edit2,
  Play,
  Youtube,
  FolderPlus,
  Copy,
  ExternalLink
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
  useSortable
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

const getYouTubeId = (url: string | undefined) => {
  if (!url) return null;
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);
  return (match && match[2].length === 11) ? match[2] : null;
};

const getDirectImageUrl = (url: string) => {
  if (!url) return '';
  const driveMatch = url.match(/\/(?:d|open\?id)=([a-zA-Z0-9_-]+)/);
  if (driveMatch && (url.includes('drive.google.com') || url.includes('docs.google.com'))) {
    return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
  }
  return url;
};

interface SortableGalleryItemProps {
  item: GalleryItem;
  isAdmin: boolean;
  onDelete: (id: string, e: React.MouseEvent) => void;
  onEdit: (item: GalleryItem) => void;
  onPreview: (item: GalleryItem) => void;
}

const SortableGalleryItem: React.FC<SortableGalleryItemProps> = ({ item, isAdmin, onDelete, onEdit, onPreview }) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id: item.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : 'auto',
    opacity: isDragging ? 0.5 : 1,
  };

  const videoId = item.videoUrl ? getYouTubeId(item.videoUrl) : null;
  const thumbnailUrl = videoId ? `https://img.youtube.com/vi/${videoId}/mqdefault.jpg` : item.imageUrl;
  const isDriveLink = !!item.driveUrl;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="group relative bg-white rounded-xl overflow-hidden shadow-sm hover:shadow-lg transition-all"
    >
      <div 
        className="aspect-square overflow-hidden cursor-pointer relative bg-slate-100 flex items-center justify-center"
        onClick={() => {
          if (isDriveLink) {
            window.open(item.driveUrl, '_blank', 'noopener,noreferrer');
          } else {
            onPreview(item);
          }
        }}
      >
        {isDriveLink ? (
          <div className="flex flex-col items-center justify-center text-church-600 group-hover:scale-110 transition-transform duration-500">
            <ExternalLink size={48} className="mb-2" />
            <span className="font-bold text-sm">Google Drive</span>
          </div>
        ) : (
          <>
            <img 
              src={thumbnailUrl} 
              alt={item.title}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              referrerPolicy="no-referrer"
            />
            {item.videoUrl && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/40 transition-colors">
                <div className="w-12 h-12 bg-white/90 rounded-full flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                  <Play size={24} className="text-church-600 ml-1" fill="currentColor" />
                </div>
              </div>
            )}
          </>
        )}
      </div>
      <div className="p-4 flex justify-between items-start">
        <div className="min-w-0 flex-1">
          <h4 className="font-bold text-slate-800 truncate">{item.title}</h4>
          <div className="flex items-center text-xs text-slate-500 mt-1">
            <Calendar size={12} className="mr-1 shrink-0" />
            {item.date}
          </div>
        </div>
      </div>
      
      {isAdmin && (
        <>
          <div
            {...attributes}
            {...listeners}
            onClick={(e) => e.stopPropagation()}
            className="absolute top-2 left-2 z-10 flex items-center gap-0.5 px-2 py-1 bg-white/95 text-church-700 border border-church-300 rounded-lg shadow-md hover:bg-church-50 cursor-grab active:cursor-grabbing touch-none transition-colors"
            title="Drag to reorder"
          >
            <GripVertical size={15} />
            <span className="text-[11px] font-bold leading-none">Drag</span>
          </div>
          <div className="absolute top-2 right-2 z-10 flex space-x-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
            <button 
              onClick={(e) => { e.stopPropagation(); onEdit(item); }}
              className="p-2 bg-white/90 text-church-600 rounded-full shadow-md hover:bg-church-50 transition"
              title="Edit Details"
            >
              <Edit2 size={16} />
            </button>
            <button 
              onClick={(e) => { 
                e.stopPropagation(); 
                const url = item.videoUrl || item.imageUrl;
                if (url) {
                  navigator.clipboard.writeText(url);
                  alert('URL copied to clipboard!');
                }
              }}
              className="p-2 bg-white/90 text-emerald-600 rounded-full shadow-md hover:bg-emerald-50 transition"
              title="Copy URL"
            >
              <Copy size={16} />
            </button>
            <button 
              onClick={(e) => onDelete(item.id, e)}
              className="p-2 bg-white/90 text-red-500 rounded-full shadow-md hover:bg-red-50 transition"
              title="Delete Item"
            >
              <Trash2 size={16} />
            </button>
          </div>
        </>
      )}
    </div>
  );
};

const KtpGallery: React.FC = () => {
  const { isAdmin } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  
  // Fellowship KTP constant category
  const currentCategory = 'Kristian Ṭhalai Pawl (KTP)';
  const currentCategoryPath = 'ktp';
  
  // Parse URL: /ktp/gallery/:folderId?
  const pathParts = location.pathname.split('/').filter(Boolean);
  const currentFolderId = pathParts[2]; // e.g. folder document ID
  
  const [folders, setFolders] = useState<GalleryFolder[]>([]);
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [allItems, setAllItems] = useState<GalleryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentFolder, setCurrentFolder] = useState<GalleryFolder | null>(null);
  const [parentFolders, setParentFolders] = useState<GalleryFolder[]>([]);
  
  // Modal states
  const [isAddingFolder, setIsAddingFolder] = useState(false);
  const [isAddingItem, setIsAddingItem] = useState(false);
  const [itemType, setItemType] = useState<'photo' | 'video' | 'drive'>('photo');
  const [isEditingItem, setIsEditingItem] = useState(false);
  const [editingItem, setEditingItem] = useState<GalleryItem | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [filePreviews, setFilePreviews] = useState<string[]>([]);
  
  const [folderForm, setFolderForm] = useState<Partial<GalleryFolder>>({ name: '', date: new Date().toISOString().split('T')[0] });
  const [itemForm, setItemForm] = useState<Partial<GalleryItem>>({ title: '', imageUrl: '', videoUrl: '', driveUrl: '', date: new Date().toISOString().split('T')[0] });
  const [selectedItem, setSelectedItem] = useState<GalleryItem | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  React.useEffect(() => {
    setLoading(true);
    
    // Fetch folders for KTP
    const unsubscribeFolders = db.collection('gallery_folders')
        .where('category', '==', currentCategory)
        .onSnapshot((snapshot: any) => {
            const folderData = snapshot.docs.map((doc: any) => ({ id: doc.id, ...doc.data() }));
            folderData.sort((a: any, b: any) => {
                const getYear = (text: string) => {
                  if (!text) return 0;
                  const matches = text.match(/\b(19|20)\d{2}\b/g);
                  return matches ? Math.max(...matches.map(m => parseInt(m, 10))) : 0;
                };
                const yearA = getYear(a.name);
                const yearB = getYear(b.name);
                if (yearA !== yearB) return yearB - yearA;
                return (b.date || '').localeCompare(a.date || '');
            });
            
            setFolders(folderData);
            
            if (currentFolderId) {
                const folder = folderData.find((f: any) => f.id === currentFolderId);
                setCurrentFolder(folder || null);
                
                // Build breadcrumbs for nested folders
                const parents: GalleryFolder[] = [];
                let current = folder;
                while (current && current.parentId) {
                  const parent = folderData.find((f: any) => f.id === current.parentId);
                  if (parent) {
                    parents.unshift(parent);
                    current = parent;
                  } else {
                    break;
                  }
                }
                setParentFolders(parents);
            } else {
                setCurrentFolder(null);
                setParentFolders([]);
            }
        }, (error: any) => {
            console.error("Error fetching folders:", error);
            handleFirestoreError(error, OperationType.GET, 'gallery_folders');
            setLoading(false);
        });

    // Fetch items
    const unsubscribeItems = db.collection('gallery')
        .where('category', '==', currentCategory)
        .onSnapshot((snapshot: any) => {
            const itemData = snapshot.docs.map((doc: any) => ({ id: doc.id, ...doc.data() }));
            setAllItems(itemData);
            
            const filteredItems = itemData.filter((item: any) => 
                (item.folderId || null) === (currentFolderId || null)
            );
            
            const sortedItems = [...filteredItems].sort((a: any, b: any) => {
                const getYear = (text: string) => {
                  if (!text) return 0;
                  const matches = text.match(/\b(19|20)\d{2}\b/g);
                  return matches ? Math.max(...matches.map(m => parseInt(m, 10))) : 0;
                };
                const yearA = getYear(a.title);
                const yearB = getYear(b.title);
                if (yearA !== yearB) return yearB - yearA;

                const orderA = a.order !== undefined ? a.order : 999999;
                const orderB = b.order !== undefined ? b.order : 999999;
                
                if (orderA !== orderB) {
                    return orderA - orderB;
                }
                return (b.date || '').localeCompare(a.date || '');
            });
            
            setItems(sortedItems);
            setLoading(false);
        }, (error: any) => {
            console.error("Error fetching items:", error);
            handleFirestoreError(error, OperationType.GET, 'gallery');
            setLoading(false);
        });

    return () => {
        unsubscribeFolders();
        unsubscribeItems();
    };
  }, [currentFolderId]);

  useEffect(() => {
    const shareUrl = getPublicShareUrl(location.pathname);
    if (currentFolderId && currentFolder) {
      const firstMedia = items.find((i) => i.imageUrl || getYouTubeThumbFromUrl(i.videoUrl));
      const thumb = firstMedia?.imageUrl || getYouTubeThumbFromUrl(firstMedia?.videoUrl) || DEFAULT_CHURCH_LOGO;
      const itemTitles = items.map((i) => i.title).filter(Boolean).slice(0, 5);
      updateShareMetaTags({
        title: `${currentFolder.name} · KTP Gallery - Champhai Bethel Kohhran`,
        description: [currentFolder.description, currentFolder.date ? `Date: ${currentFolder.date}` : '', itemTitles.join(', ')].filter(Boolean).join(' · ') || `${currentFolder.name} — KTP Picture Gallery.`,
        imageUrl: thumb,
        url: shareUrl,
      });
    } else {
      const firstMedia = allItems.find((i) => i.imageUrl || getYouTubeThumbFromUrl(i.videoUrl));
      const thumb = firstMedia?.imageUrl || getYouTubeThumbFromUrl(firstMedia?.videoUrl) || DEFAULT_CHURCH_LOGO;
      const folderNames = folders.map((f) => f.name).filter(Boolean).slice(0, 5);
      updateShareMetaTags({
        title: `KTP Picture Gallery - Champhai Bethel Kohhran`,
        description: folderNames.length
          ? `Kristian Ṭhalai Pawl (KTP) Picture Gallery: ${folderNames.join(', ')}.`
          : `Kristian Ṭhalai Pawl (KTP) thlalak leh video dahkhawmna — Champhai Bethel Kohhran.`,
        imageUrl: thumb,
        url: shareUrl,
      });
    }
  }, [location.pathname, currentFolderId, currentFolder, items, allItems, folders]);

  const handleSaveFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderForm.name) return;
    
    try {
        await db.collection('gallery_folders').add({
            ...folderForm,
            category: currentCategory,
            parentId: currentFolderId || null
        });
        setIsAddingFolder(false);
        setFolderForm({ name: '', date: new Date().toISOString().split('T')[0] });
    } catch (error) {
        console.error("Error adding folder:", error);
        handleFirestoreError(error, OperationType.CREATE, 'gallery_folders');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      setSelectedFiles(prev => [...prev, ...files]);
      
      files.forEach(file => {
        const reader = new FileReader();
        reader.onloadend = () => {
          setFilePreviews(prev => [...prev, reader.result as string]);
        };
        reader.readAsDataURL(file);
      });
    }
  };

  const handleRemoveFile = (index: number) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
    setFilePreviews(prev => prev.filter((_, i) => i !== index));
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemForm.title) return;
    
    if (itemType === 'photo' && selectedFiles.length === 0 && !itemForm.imageUrl) return;
    if (itemType === 'video' && !itemForm.videoUrl) return;
    if (itemType === 'drive' && !itemForm.driveUrl) return;

    setUploading(true);
    setUploadProgress(0);

    try {
        if (itemType === 'video') {
            await db.collection('gallery').add({
                title: itemForm.title,
                date: itemForm.date,
                videoUrl: itemForm.videoUrl,
                category: currentCategory,
                folderId: currentFolderId || null,
                order: items.length
            });
        } else if (itemType === 'drive') {
            await db.collection('gallery').add({
                title: itemForm.title,
                date: itemForm.date,
                driveUrl: itemForm.driveUrl,
                category: currentCategory,
                folderId: currentFolderId || null,
                order: items.length
            });
        } else if (selectedFiles.length === 0 && itemForm.imageUrl) {
            await db.collection('gallery').add({
                title: itemForm.title,
                date: itemForm.date,
                imageUrl: getDirectImageUrl(itemForm.imageUrl),
                category: currentCategory,
                folderId: currentFolderId || null,
                order: items.length
            });
        } else {
            const totalFiles = selectedFiles.length;
            let completedFiles = 0;

            for (let i = 0; i < selectedFiles.length; i++) {
                const file = selectedFiles[i];
                const fileExt = file.name.split('.').pop();
                const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`;
                const storagePath = `gallery/ktp/${fileName}`;
                const storageRef = storage.ref().child(storagePath);
                
                const uploadTask = storageRef.put(file);
                
                const downloadUrl = await new Promise<string>((resolve, reject) => {
                    uploadTask.on(
                        'state_changed',
                        (snapshot) => {
                            const fileProgress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
                            const overallProgress = ((completedFiles * 100) + fileProgress) / totalFiles;
                            setUploadProgress(overallProgress);
                        },
                        (error) => reject(error),
                        async () => {
                            const url = await uploadTask.snapshot.ref.getDownloadURL();
                            resolve(url);
                        }
                    );
                });

                const order = items.length + i;

                await db.collection('gallery').add({
                    title: totalFiles > 1 ? `${itemForm.title} (${i + 1})` : itemForm.title,
                    date: itemForm.date,
                    imageUrl: downloadUrl,
                    category: currentCategory,
                    folderId: currentFolderId || null,
                    order: order
                });

                completedFiles++;
                setUploadProgress((completedFiles / totalFiles) * 100);
            }
        }

        setIsAddingItem(false);
        setItemForm({ title: '', imageUrl: '', videoUrl: '', date: new Date().toISOString().split('T')[0] });
        setSelectedFiles([]);
        setFilePreviews([]);
        setUploadProgress(0);
    } catch (error) {
        console.error("Error adding items:", error);
        handleFirestoreError(error, OperationType.CREATE, 'gallery');
    } finally {
        setUploading(false);
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const oldIndex = items.findIndex((item) => item.id === active.id);
      const newIndex = items.findIndex((item) => item.id === over.id);

      const newItems = arrayMove(items, oldIndex, newIndex);
      setItems(newItems);

      try {
        const batch = db.batch();
        newItems.forEach((item, index) => {
          const ref = db.collection('gallery').doc(item.id);
          batch.update(ref, { order: index });
        });
        await batch.commit();
      } catch (error) {
        console.error("Error updating item order:", error);
      }
    }
  };

  const handleUpdateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !editingItem.title) return;
    
    try {
        const updateData: any = {
            title: editingItem.title,
            date: editingItem.date,
        };
        if (editingItem.videoUrl !== undefined) updateData.videoUrl = editingItem.videoUrl || null;
        if (editingItem.driveUrl !== undefined) updateData.driveUrl = editingItem.driveUrl || null;

        await db.collection('gallery').doc(editingItem.id).update(updateData);
        setIsEditingItem(false);
        setEditingItem(null);
    } catch (error) {
        console.error("Error updating item:", error);
        handleFirestoreError(error, OperationType.UPDATE, `gallery/${editingItem.id}`);
    }
  };

  const handleDeleteFolder = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (!window.confirm("Are you sure you want to delete this folder and all its contents?")) return;
    
    try {
        const itemsSnapshot = await db.collection('gallery').where('folderId', '==', id).get();
        const batch = db.batch();
        itemsSnapshot.docs.forEach((doc: any) => batch.delete(doc.ref));
        await batch.commit();
        
        await db.collection('gallery_folders').doc(id).delete();
        if (currentFolderId === id) navigate(`/ktp/gallery`);
    } catch (error) {
        console.error("Error deleting folder:", error);
        handleFirestoreError(error, OperationType.DELETE, `gallery_folders/${id}`);
    }
  };

  const handleDeleteItem = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm("Delete this item?")) return;
    try {
        await db.collection('gallery').doc(id).delete();
    } catch (error) {
        console.error("Error deleting item:", error);
        handleFirestoreError(error, OperationType.DELETE, `gallery/${id}`);
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-100 animate-in fade-in duration-300 overflow-hidden">
      {/* Breadcrumbs */}
      <div className="bg-slate-50 p-4 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center space-x-2 text-sm text-slate-600">
          <Link to="/ktp/gallery" className="hover:text-church-600 transition">Gallery</Link>
          {parentFolders.map((pf) => (
            <React.Fragment key={pf.id}>
              <ChevronRight size={14} className="text-slate-400" />
              <Link to={`/ktp/gallery/${pf.id}`} className="hover:text-church-600 transition">
                {pf.name}
              </Link>
            </React.Fragment>
          ))}
          {currentFolder && (
            <>
              <ChevronRight size={14} className="text-slate-400" />
              <span className="font-bold text-church-700">{currentFolder.name}</span>
            </>
          )}
        </div>
        
        {currentFolderId && (
          <button 
            onClick={() => navigate(currentFolder?.parentId ? `/ktp/gallery/${currentFolder.parentId}` : '/ktp/gallery')}
            className="flex items-center text-sm font-medium text-slate-500 hover:text-church-600 transition"
          >
            <ArrowLeft size={16} className="mr-1" /> Back
          </button>
        )}
      </div>

      <div className="p-6">
        <div className="flex justify-between items-center mb-8">
          <h2 className="text-2xl font-bold text-slate-900">
            {currentFolder ? currentFolder.name : 'Picture Gallery'}
          </h2>
          
          {isAdmin && (
            <div className="flex space-x-2">
              <button 
                onClick={() => setIsAddingFolder(true)}
                className="flex items-center px-4 py-2 bg-church-600 text-white rounded-lg hover:bg-church-700 transition shadow-sm text-sm"
              >
                <FolderPlus size={18} className="mr-2" /> New Folder
              </button>
              <button 
                onClick={() => {
                  setItemType('photo');
                  setIsAddingItem(true);
                }}
                className="flex items-center px-4 py-2 bg-white text-church-600 border border-church-200 rounded-lg hover:bg-church-50 transition shadow-sm text-sm"
              >
                <Plus size={18} className="mr-2" /> Add Content
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20">
            <Loader2 className="animate-spin text-church-600 mb-4" size={48} />
            <p className="text-slate-500">Loading gallery...</p>
          </div>
        ) : (
          <>
            {/* Folders */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6 mb-12">
              {folders.filter(f => (f.parentId || null) === (currentFolderId || null)).map((folder) => (
                <Link 
                  key={folder.id}
                  to={`/ktp/gallery/${folder.id}`}
                  className="group relative bg-white p-4 rounded-xl border border-slate-200 hover:border-church-300 hover:shadow-md transition-all text-center"
                >
                  <div className="mb-3 flex justify-center">
                    {(() => {
                      const getAllItemsInFolder = (folderId: string): GalleryItem[] => {
                        let folderItems = allItems.filter(item => item.folderId === folderId);
                        
                        const subfolders = folders.filter(f => f.parentId === folderId);
                        for (const subfolder of subfolders) {
                          folderItems = [...folderItems, ...getAllItemsInFolder(subfolder.id)];
                        }
                        return folderItems;
                      };

                      const folderItems = getAllItemsInFolder(folder.id);
                      
                      if (folderItems.length > 0) {
                        // Choose a random item for the thumbnail
                        const randomItem = folderItems[Math.floor(Math.random() * folderItems.length)];
                        const videoId = randomItem.videoUrl ? getYouTubeId(randomItem.videoUrl) : null;
                        const thumbnailUrl = videoId ? `https://img.youtube.com/vi/${videoId}/mqdefault.jpg` : randomItem.imageUrl;
                        
                        return (
                          <div className="relative w-full aspect-square max-w-[120px] rounded-lg overflow-hidden shadow-inner bg-slate-100">
                            <img 
                              src={thumbnailUrl} 
                              alt={folder.name} 
                              className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                              referrerPolicy="no-referrer"
                            />
                            <div className="absolute inset-0 bg-black/10 group-hover:bg-black/0 transition-colors" />
                            <div className="absolute bottom-0 right-0 p-1 bg-white/80 rounded-tl-lg">
                              <Folder size={12} className="text-amber-500" fill="currentColor" />
                            </div>
                          </div>
                        );
                      }
                      
                      return (
                        <Folder size={48} className="text-amber-400 group-hover:scale-110 transition-transform" fill="currentColor" fillOpacity={0.2} />
                      );
                    })()}
                  </div>
                  <h4 className="font-bold text-slate-800 truncate">{folder.name}</h4>
                  <p className="text-xs text-slate-500 mt-1">{folder.date}</p>
                  
                  {isAdmin && (
                    <button 
                      onClick={(e) => handleDeleteFolder(folder.id, e)}
                      className="absolute top-2 right-2 p-1.5 text-red-500 opacity-0 group-hover:opacity-100 hover:bg-red-50 rounded-full transition"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </Link>
              ))}
              
              {folders.filter(f => (f.parentId || null) === (currentFolderId || null)).length === 0 && !currentFolderId && (
                <div className="col-span-full py-12 text-center bg-slate-50 rounded-2xl border-2 border-dashed border-slate-200">
                  <Folder size={48} className="mx-auto text-slate-300 mb-3" />
                  <p className="text-slate-500">No folders created yet.</p>
                  {isAdmin && <p className="text-sm text-church-600 mt-2">Click "New Folder" to get started.</p>}
                </div>
              )}
            </div>

            {/* Items */}
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={items.map(i => i.id)}
                strategy={rectSortingStrategy}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                  {items.map((item) => (
                    <SortableGalleryItem
                      key={item.id}
                      item={item}
                      isAdmin={isAdmin}
                      onDelete={handleDeleteItem}
                      onEdit={(item) => {
                        setEditingItem(item);
                        setIsEditingItem(true);
                      }}
                      onPreview={setSelectedItem}
                    />
                  ))}
                  
                  {items.length === 0 && (
                    <div className="col-span-full py-12 text-center bg-slate-50 rounded-2xl border-2 border-dashed border-slate-200">
                      <ImageIcon size={48} className="mx-auto text-slate-300 mb-3" />
                      <p className="text-slate-500">No photos or videos in this folder.</p>
                      {isAdmin && <p className="text-sm text-church-600 mt-2">Click "Add Content" to upload.</p>}
                    </div>
                  )}
                </div>
              </SortableContext>
            </DndContext>
          </>
        )}
      </div>

      {/* Modals */}
      <AnimatePresence>
        {/* Edit Item Modal */}
        {isEditingItem && editingItem && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
            >
              <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-church-900 text-white">
                <h3 className="text-xl font-bold">Edit Details</h3>
                <button onClick={() => setIsEditingItem(false)} className="text-white/70 hover:text-white transition">
                  <X size={24} />
                </button>
              </div>
              <form onSubmit={handleUpdateItem} className="p-6 space-y-4">
                {editingItem.imageUrl && (
                  <div className="flex justify-center mb-4">
                    <img 
                      src={editingItem.imageUrl} 
                      alt="Preview" 
                      className="h-32 w-32 object-cover rounded-lg shadow-sm"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Caption / Title</label>
                  <input 
                    type="text" 
                    required
                    value={editingItem.title}
                    onChange={(e) => setEditingItem({ ...editingItem, title: e.target.value })}
                    className="w-full px-4 py-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-church-500 outline-none transition"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Date</label>
                  <input 
                    type="date" 
                    required
                    value={editingItem.date}
                    onChange={(e) => setEditingItem({ ...editingItem, date: e.target.value })}
                    className="w-full px-4 py-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-church-500 outline-none transition"
                  />
                </div>
                
                <div className="flex space-x-3 pt-4">
                  <button 
                    type="button"
                    onClick={() => setIsEditingItem(false)}
                    className="flex-1 px-4 py-3 border border-slate-200 text-slate-600 rounded-lg font-bold hover:bg-slate-50 transition"
                  >
                    Cancel
                  </button>
                  <button 
                    type="submit"
                    className="flex-1 px-4 py-3 bg-church-600 text-white rounded-lg font-bold hover:bg-church-700 transition flex items-center justify-center shadow-md"
                  >
                    <Save size={20} className="mr-2" /> Save Changes
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}

        {/* Add Folder Modal */}
        {isAddingFolder && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
            >
              <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-church-900 text-white">
                <h3 className="text-xl font-bold">Create New Folder</h3>
                <button onClick={() => setIsAddingFolder(false)} className="text-white/70 hover:text-white transition">
                  <X size={24} />
                </button>
              </div>
              <form onSubmit={handleSaveFolder} className="p-6 space-y-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Folder Name</label>
                  <input 
                    required
                    type="text"
                    className="w-full border border-slate-300 rounded-lg p-3 focus:ring-2 focus:ring-church-500 outline-none transition"
                    placeholder="e.g. KTP Conference 2024"
                    value={folderForm.name}
                    onChange={e => setFolderForm({...folderForm, name: e.target.value})}
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Date</label>
                  <input 
                    required
                    type="date"
                    className="w-full border border-slate-300 rounded-lg p-3 focus:ring-2 focus:ring-church-500 outline-none transition"
                    value={folderForm.date}
                    onChange={e => setFolderForm({...folderForm, date: e.target.value})}
                  />
                </div>
                <div className="flex space-x-3 pt-4">
                  <button 
                    type="button"
                    onClick={() => setIsAddingFolder(false)}
                    className="flex-1 px-4 py-3 border border-slate-300 rounded-lg font-bold text-slate-700 hover:bg-slate-50 transition"
                  >
                    Cancel
                  </button>
                  <button 
                    type="submit"
                    className="flex-1 px-4 py-3 bg-church-600 text-white rounded-lg font-bold hover:bg-church-700 transition flex items-center justify-center shadow-md"
                  >
                    <Save size={18} className="mr-2" /> Create Folder
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}

        {/* Add Item Modal */}
        {isAddingItem && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden"
            >
              <div className="shrink-0 px-5 py-3.5 border-b border-slate-100 flex justify-between items-center bg-church-900 text-white">
                <h3 className="text-lg font-bold">Add New {itemType === 'photo' ? 'Photo' : 'Video'}</h3>
                <button onClick={() => setIsAddingItem(false)} className="text-white/70 hover:text-white transition">
                  <X size={22} />
                </button>
              </div>
              
              <div className="shrink-0 flex border-b border-slate-100">
                <button 
                  type="button"
                  onClick={() => setItemType('photo')}
                  className={`flex-1 py-2.5 text-sm font-bold transition ${itemType === 'photo' ? 'text-church-600 border-b-2 border-church-600 bg-church-50/50' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  Photo
                </button>
                <button 
                  type="button"
                  onClick={() => setItemType('video')}
                  className={`flex-1 py-2.5 text-sm font-bold transition ${itemType === 'video' ? 'text-church-600 border-b-2 border-church-600 bg-church-50/50' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  Video
                </button>
              </div>

              <form onSubmit={handleSaveItem} className="flex flex-col flex-1 min-h-0">
                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Title</label>
                      <input 
                        required
                        type="text"
                        disabled={uploading}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-church-500 outline-none transition disabled:bg-slate-50"
                        placeholder={`e.g. ${itemType === 'photo' ? 'Group Photo' : 'Worship Video'}`}
                        value={itemForm.title}
                        onChange={e => setItemForm({...itemForm, title: e.target.value})}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Date</label>
                      <input 
                        required
                        type="date"
                        disabled={uploading}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-church-500 outline-none transition disabled:bg-slate-50"
                        value={itemForm.date}
                        onChange={e => setItemForm({...itemForm, date: e.target.value})}
                      />
                    </div>
                  </div>
                  
                  {itemType === 'photo' ? (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Upload Photos</label>
                      <div className="mt-1 flex flex-col items-center justify-center px-4 py-3.5 border-2 border-slate-300 border-dashed rounded-lg hover:border-church-400 transition-colors relative overflow-hidden">
                        {filePreviews.length > 0 ? (
                          <div className="w-full space-y-2.5">
                            <div className="grid grid-cols-4 gap-1.5 max-h-36 overflow-y-auto p-1">
                              {filePreviews.map((preview, idx) => (
                                <div key={idx} className="relative aspect-square rounded-md overflow-hidden group">
                                  <img src={preview} alt="Preview" className="w-full h-full object-cover" />
                                  <button 
                                    type="button"
                                    onClick={() => handleRemoveFile(idx)}
                                    className="absolute top-0.5 right-0.5 bg-red-500 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition"
                                    disabled={uploading}
                                  >
                                    <X size={11} />
                                  </button>
                                </div>
                              ))}
                            </div>
                            <div className="text-center">
                              <label className="cursor-pointer text-xs font-bold text-church-600 hover:text-church-500">
                                + Add more photos ({filePreviews.length} selected)
                                <input 
                                  type="file" 
                                  className="sr-only" 
                                  multiple
                                  accept="image/*"
                                  onChange={handleFileChange}
                                  disabled={uploading}
                                />
                              </label>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1 text-center">
                            <Upload className="mx-auto h-8 w-8 text-slate-400" />
                            <div className="flex justify-center text-sm text-slate-600">
                              <label className="relative cursor-pointer bg-white rounded-md font-medium text-church-600 hover:text-church-500 focus-within:outline-none">
                                <span>Upload files</span>
                                <input 
                                  type="file" 
                                  className="sr-only" 
                                  multiple
                                  accept="image/*"
                                  onChange={handleFileChange}
                                  disabled={uploading}
                                />
                              </label>
                              <p className="pl-1">or drag and drop</p>
                            </div>
                          </div>
                        )}
                        
                        {uploading && (
                          <div className="absolute inset-0 bg-white/80 backdrop-blur-[1px] flex flex-col items-center justify-center p-4 z-10">
                            <Loader2 className="animate-spin text-church-600 mb-2" size={28} />
                            <p className="text-xs font-bold text-church-700">{Math.round(uploadProgress)}% Uploading...</p>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">YouTube Video URL</label>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                          <Youtube size={16} className="text-slate-400" />
                        </div>
                        <input 
                          required
                          type="url"
                          className="w-full border border-slate-300 rounded-lg pl-9 pr-3 py-2 text-sm focus:ring-2 focus:ring-church-500 outline-none transition"
                          placeholder="https://www.youtube.com/watch?v=..."
                          value={itemForm.videoUrl}
                          onChange={e => setItemForm({...itemForm, videoUrl: e.target.value})}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="shrink-0 px-4 sm:px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex space-x-3">
                  <button 
                    type="button"
                    disabled={uploading}
                    onClick={() => setIsAddingItem(false)}
                    className="flex-1 px-4 py-2.5 border border-slate-300 bg-white rounded-lg font-bold text-sm text-slate-700 hover:bg-slate-50 transition disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button 
                    type="submit"
                    disabled={uploading || (itemType === 'photo' && selectedFiles.length === 0 && !itemForm.imageUrl) || (itemType === 'video' && !itemForm.videoUrl)}
                    className="flex-1 px-4 py-2.5 bg-church-600 text-white rounded-lg font-bold text-sm hover:bg-church-700 transition flex items-center justify-center shadow-md disabled:opacity-50"
                  >
                    {uploading ? 'Uploading...' : 'Save'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}

        {/* Preview Modal */}
        {selectedItem && (
          <div 
            className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md"
            onClick={() => setSelectedItem(null)}
          >
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="relative max-w-5xl w-full max-h-[90vh] flex flex-col items-center justify-center"
              onClick={e => e.stopPropagation()}
            >
              <button 
                onClick={() => setSelectedItem(null)}
                className="absolute -top-12 right-0 text-white hover:text-church-300 transition"
              >
                <X size={32} />
              </button>
              
              {selectedItem.videoUrl ? (
                <div className="w-full aspect-video bg-black rounded-xl overflow-hidden shadow-2xl">
                  <iframe
                    src={`https://www.youtube.com/embed/${getYouTubeId(selectedItem.videoUrl)}?autoplay=1`}
                    title={selectedItem.title}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  ></iframe>
                </div>
              ) : (
                <img 
                  src={selectedItem.imageUrl} 
                  alt={selectedItem.title}
                  className="max-w-full max-h-[80vh] object-contain rounded-lg shadow-2xl"
                  referrerPolicy="no-referrer"
                />
              )}
              
              <div className="mt-6 text-center text-white">
                <h3 className="text-2xl font-bold">{selectedItem.title}</h3>
                <p className="text-white/60 mt-1 flex items-center justify-center">
                  <Calendar size={16} className="mr-2" />
                  {selectedItem.date}
                </p>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default KtpGallery;

