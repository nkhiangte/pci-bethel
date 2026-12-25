import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { GalleryItem, GalleryFolder } from '../types';
import { db, auth, storage, handleFirestoreError, OperationType } from '../services/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { updateShareMetaTags, DEFAULT_CHURCH_LOGO, getPublicShareUrl, getYouTubeThumbFromUrl } from '../utils/shareUtils';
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
  CheckCircle2,
  GripVertical,
  Edit2,
  Play,
  Youtube,
  FolderPlus,
  FolderInput,
  Search,
  Check,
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
  verticalListSortingStrategy,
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
  
  // Google Drive conversion
  // Standard: https://drive.google.com/file/d/FILE_ID/view?usp=sharing
  // Direct: https://lh3.googleusercontent.com/d/FILE_ID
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

const Gallery: React.FC = () => {
  const { isAdmin } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  
  // Parse URL: /gallery/:category?/:folderId?
  const pathParts = location.pathname.split('/').filter(Boolean);
  const currentCategoryPath = pathParts[1]; // e.g. 'committees'
  const currentFolderId = pathParts[2]; // e.g. folder document ID
  
  const categories = [
    { name: 'Committees', path: 'committees', label: t.gallery.categories.committees },
    { name: 'Kohhran Chetna', path: 'kohhran-chetna', label: t.gallery.categories.chetna },
    { name: 'Kohhran Hunpui', path: 'kohhran-hunpui', label: t.gallery.categories.hunpui },
    { name: 'Inkhawmpui', path: 'inkhawmpui', label: t.gallery.categories.inkhawmpui },
    { name: 'Videos', path: 'videos', label: t.gallery.categories.videos },
  ];
  
  const currentCategory = categories.find(c => c.path === currentCategoryPath)?.label as GalleryFolder['category'] | undefined;
  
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
  const [categoryThumbnails, setCategoryThumbnails] = useState<Record<string, string>>({});

  // Move folder states
  const [movingFolder, setMovingFolder] = useState<GalleryFolder | null>(null);
  const [allAvailableFolders, setAllAvailableFolders] = useState<GalleryFolder[]>([]);
  const [moveTargetCategory, setMoveTargetCategory] = useState<GalleryFolder['category']>('Kohhran Hunpui');
  const [moveTargetParentId, setMoveTargetParentId] = useState<string | null>(null);
  const [moveFolderSearch, setMoveFolderSearch] = useState('');
  const [loadingMoveFolders, setLoadingMoveFolders] = useState(false);
  const [movingInProgress, setMovingInProgress] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);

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

  useEffect(() => {
    if (!currentCategory) {
        setLoading(false);
        return;
    }
    
    setLoading(true);
    
    // Fetch folders for this category
    const unsubscribeFolders = db.collection('gallery_folders')
        .where('category', '==', currentCategory)
        .onSnapshot((snapshot: any) => {
            const folderData = snapshot.docs.map((doc: any) => ({ id: doc.id, ...doc.data() }));
            // Sort in memory to avoid index requirement
            folderData.sort((a: any, b: any) => (b.date || '').localeCompare(a.date || ''));
            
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
            
            // Filter in memory to handle legacy items without folderId
            const filteredItems = itemData.filter((item: any) => 
                (item.folderId || null) === (currentFolderId || null)
            );
            // Sort by order first, then by date
            const sortedItems = [...filteredItems].sort((a: any, b: any) => {
                const orderA = a.order !== undefined ? a.order : 999999;
                const orderB = b.order !== undefined ? b.order : 999999;
                
                if (orderA !== orderB) {
                    return orderA - orderB;
                }
                // Tie-breaker: date (newest first)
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
  }, [currentCategory, currentFolderId]);

  // Fetch random thumbnails for categories on main page
  useEffect(() => {
    if (currentCategoryPath) return;

    const fetchCategoryThumbnails = async () => {
      const thumbs: Record<string, string> = {};
      
      for (const cat of categories) {
        try {
          const snapshot = await db.collection('gallery')
            .where('category', '==', cat.label)
            .limit(50)
            .get();
          
          if (!snapshot.empty) {
            const docs = snapshot.docs;
            const randomDoc = docs[Math.floor(Math.random() * docs.length)].data();
            
            const videoId = randomDoc.videoUrl ? getYouTubeId(randomDoc.videoUrl) : null;
            const thumb = videoId ? `https://img.youtube.com/vi/${videoId}/mqdefault.jpg` : randomDoc.imageUrl;
            
            if (thumb) {
              thumbs[cat.path] = thumb;
            }
          }
        } catch (error) {
          console.error(`Error fetching thumbnail for ${cat.label}:`, error);
        }
      }
      setCategoryThumbnails(thumbs);
    };

    fetchCategoryThumbnails();
  }, [currentCategoryPath, t.gallery.categories]);

  useEffect(() => {
    const shareUrl = getPublicShareUrl(location.pathname);
    if (currentFolderId && currentFolder) {
      const firstMedia = items.find((i) => i.imageUrl || getYouTubeThumbFromUrl(i.videoUrl));
      const thumb = firstMedia?.imageUrl || getYouTubeThumbFromUrl(firstMedia?.videoUrl) || DEFAULT_CHURCH_LOGO;
      const itemTitles = items.map((i) => i.title).filter(Boolean).slice(0, 5);
      const descParts = [
        currentFolder.description,
        currentFolder.date ? `Date: ${currentFolder.date}` : '',
        currentFolder.category,
        items.length > 0 ? `${items.length} media items${itemTitles.length ? `: ${itemTitles.join(', ')}` : ''}` : ''
      ].filter(Boolean);
      updateShareMetaTags({
        title: `${currentFolder.name} - Champhai Bethel Kohhran`,
        description: descParts.join(' · ') || `${currentFolder.name} Gallery - Champhai Bethel Kohhran`,
        imageUrl: thumb,
        url: shareUrl,
      });
    } else if (currentCategory) {
      const firstMedia = allItems.find((i) => i.imageUrl || getYouTubeThumbFromUrl(i.videoUrl));
      const thumb = firstMedia?.imageUrl || getYouTubeThumbFromUrl(firstMedia?.videoUrl) || DEFAULT_CHURCH_LOGO;
      const folderNames = folders.map((f) => f.name).filter(Boolean).slice(0, 5);
      updateShareMetaTags({
        title: `${currentCategory} · Gallery - Champhai Bethel Kohhran`,
        description: folderNames.length
          ? `${currentCategory} Gallery: ${folderNames.join(', ')}.`
          : `${currentCategory} thlalak leh video dahkhawmna — Champhai Bethel Kohhran.`,
        imageUrl: thumb,
        url: shareUrl,
      });
    } else {
      const firstCatThumb = Object.values(categoryThumbnails)[0];
      updateShareMetaTags({
        title: `Kohhran Gallery - Champhai Bethel Kohhran`,
        description: `Kohhran thlalak leh video dahkhawmna — Champhai Bethel Kohhran.`,
        imageUrl: firstCatThumb || DEFAULT_CHURCH_LOGO,
        url: shareUrl,
      });
    }
  }, [location.pathname, currentFolderId, currentFolder, currentCategory, items, allItems, folders, categoryThumbnails]);

  const handleSaveFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderForm.name || !currentCategory) return;
    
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
    if (!itemForm.title || !currentCategory) return;
    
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
            // Manual URL path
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
                const storagePath = `gallery/${currentCategoryPath}/${fileName}`;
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

                // Use current items length + i as order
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

      // Update Firestore with new orders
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
        // Delete items in folder first
        const itemsSnapshot = await db.collection('gallery').where('folderId', '==', id).get();
        const batch = db.batch();
        itemsSnapshot.docs.forEach((doc: any) => batch.delete(doc.ref));
        await batch.commit();
        
        // Delete folder
        await db.collection('gallery_folders').doc(id).delete();
        if (currentFolderId === id) navigate(`/gallery/${currentCategoryPath}`);
    } catch (error) {
        console.error("Error deleting folder:", error);
        handleFirestoreError(error, OperationType.DELETE, `gallery_folders/${id}`);
    }
  };

  const getSubtreeFolderIds = (rootId: string, folderPool: GalleryFolder[]): Set<string> => {
    const ids = new Set<string>([rootId]);
    const queue = [rootId];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const f of folderPool) {
        if (f.parentId === curr && !ids.has(f.id)) {
          ids.add(f.id);
          queue.push(f.id);
        }
      }
    }
    return ids;
  };

  const openMoveFolderModal = async (folder: GalleryFolder, e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    setMovingFolder(folder);
    setMoveTargetCategory(folder.category);
    setMoveTargetParentId(folder.parentId || null);
    setMoveFolderSearch('');
    setMoveError(null);
    setAllAvailableFolders(folders);
    setLoadingMoveFolders(true);

    try {
      const snap = await db.collection('gallery_folders').get();
      const fetched: GalleryFolder[] = snap.docs.map((doc: any) => ({ id: doc.id, ...doc.data() }));
      fetched.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      setAllAvailableFolders(fetched);
    } catch (error) {
      console.error("Error loading folders for move:", error);
    } finally {
      setLoadingMoveFolders(false);
    }
  };

  const handleConfirmMoveFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movingFolder) return;

    const currentParent = movingFolder.parentId || null;
    const nextParent = moveTargetParentId || null;
    const sameLocation = moveTargetCategory === movingFolder.category && nextParent === currentParent;
    if (sameLocation) {
      setMovingFolder(null);
      return;
    }

    const folderPool = allAvailableFolders.length > 0 ? allAvailableFolders : folders;
    const subtreeIds = getSubtreeFolderIds(movingFolder.id, folderPool);
    if (nextParent && subtreeIds.has(nextParent)) {
      setMoveError("Cannot move a folder into itself or one of its own subfolders.");
      return;
    }

    setMovingInProgress(true);
    setMoveError(null);

    try {
      if (moveTargetCategory === movingFolder.category) {
        // Same category: updating parentId moves the entire folder + all subfolders & items underneath it
        await db.collection('gallery_folders').doc(movingFolder.id).update({
          parentId: nextParent,
        });
      } else {
        // Cross-category move: update target folder, all descendant subfolders, and all items inside the subtree
        const ops: Array<{ ref: any; data: Record<string, any> }> = [];
        ops.push({
          ref: db.collection('gallery_folders').doc(movingFolder.id),
          data: { parentId: nextParent, category: moveTargetCategory },
        });

        for (const fid of subtreeIds) {
          if (fid !== movingFolder.id) {
            ops.push({
              ref: db.collection('gallery_folders').doc(fid),
              data: { category: moveTargetCategory },
            });
          }
        }

        const catItemsSnap = await db.collection('gallery').where('category', '==', movingFolder.category).get();
        catItemsSnap.docs.forEach((doc: any) => {
          const data = doc.data();
          if (data.folderId && subtreeIds.has(data.folderId)) {
            ops.push({
              ref: doc.ref,
              data: { category: moveTargetCategory },
            });
          }
        });

        const CHUNK_SIZE = 450;
        for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
          const batch = db.batch();
          ops.slice(i, i + CHUNK_SIZE).forEach((op) => batch.update(op.ref, op.data));
          await batch.commit();
        }

        if (currentFolderId === movingFolder.id) {
          const targetCatObj = categories.find((c) => c.name === moveTargetCategory || c.label === moveTargetCategory);
          if (targetCatObj) {
            navigate(`/gallery/${targetCatObj.path}/${movingFolder.id}`);
          }
        }
      }

      setMovingFolder(null);
    } catch (error: any) {
      console.error("Error moving folder:", error);
      setMoveError(error?.message || "Failed to move folder. Please try again.");
      handleFirestoreError(error, OperationType.UPDATE, `gallery_folders/${movingFolder.id}`);
    } finally {
      setMovingInProgress(false);
    }
  };

  const handleDeleteItem = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm("Delete this image?")) return;
    try {
        await db.collection('gallery').doc(id).delete();
    } catch (error) {
        console.error("Error deleting item:", error);
        handleFirestoreError(error, OperationType.DELETE, `gallery/${id}`);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      {/* Hero Section */}
      <div className="bg-church-900 text-white py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <motion.h1 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-4xl font-bold mb-4"
          >
            {t.gallery.title}
          </motion.h1>
          <motion.p 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2 }}
            className="text-church-100 max-w-2xl mx-auto"
          >
            {t.gallery.subtitle}
          </motion.p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-8">
        {/* Navigation Breadcrumbs */}
        <div className="bg-white rounded-xl shadow-sm p-4 mb-8 flex items-center justify-between">
          <div className="flex items-center space-x-2 text-sm text-slate-600">
            <Link to="/gallery" className="hover:text-church-600 transition">{t.gallery.breadcrumb}</Link>
            {currentCategory && (
              <>
                <ChevronRight size={14} className="text-slate-400" />
                <Link to={`/gallery/${currentCategoryPath}`} className={`hover:text-church-600 transition ${!currentFolderId ? 'font-bold text-church-700' : ''}`}>
                  {currentCategory}
                </Link>
              </>
            )}
            {parentFolders.map((pf) => (
              <React.Fragment key={pf.id}>
                <ChevronRight size={14} className="text-slate-400" />
                <Link to={`/gallery/${currentCategoryPath}/${pf.id}`} className="hover:text-church-600 transition">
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
          
          {currentCategoryPath && (
            <button 
              onClick={() => navigate(currentFolderId ? `/gallery/${currentCategoryPath}` : '/gallery')}
              className="flex items-center text-sm font-medium text-slate-500 hover:text-church-600 transition"
            >
              <ArrowLeft size={16} className="mr-1" /> {t.gallery.back}
            </button>
          )}
        </div>

        {/* Main Content */}
        {!currentCategoryPath ? (
          /* Category Selection */
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {categories.map((cat, idx) => (
              <motion.div
                key={cat.path}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.1 }}
              >
                <Link 
                  to={`/gallery/${cat.path}`}
                  className="group block bg-white rounded-2xl shadow-md overflow-hidden hover:shadow-xl transition-all duration-300 transform hover:-translate-y-1"
                >
                  <div className="h-48 bg-church-100 flex items-center justify-center group-hover:bg-church-200 transition-colors overflow-hidden relative">
                    {categoryThumbnails[cat.path] ? (
                      <>
                        <img 
                          src={categoryThumbnails[cat.path]} 
                          alt={cat.label}
                          className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                          referrerPolicy="no-referrer"
                        />
                        <div className="absolute inset-0 bg-black/20 group-hover:bg-black/0 transition-colors" />
                        <div className="absolute bottom-3 right-3 p-2 bg-white/90 rounded-full shadow-lg">
                          <Folder size={20} className="text-amber-500" fill="currentColor" />
                        </div>
                      </>
                    ) : (
                      <Folder size={64} className="text-church-400 group-hover:scale-110 transition-transform duration-300" fill="currentColor" fillOpacity={0.1} />
                    )}
                  </div>
                  <div className="p-6 text-center">
                    <h3 className="text-xl font-bold text-slate-800 mb-2">{cat.label}</h3>
                    <p className="text-sm text-slate-500">{t.gallery.viewFolders}</p>
                  </div>
                </Link>
              </motion.div>
            ))}
          </div>
        ) : (
          /* Category View (Folders or Items) */
          <div>
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-bold text-slate-800">
                {currentFolder ? currentFolder.name : currentCategory}
              </h2>
              
              {isAdmin && (
                <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3">
                  <div className="flex flex-wrap gap-2">
                    {currentFolder && (
                      <button
                        type="button"
                        onClick={() => openMoveFolderModal(currentFolder)}
                        className="flex items-center px-3.5 py-2 bg-white text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition shadow-sm text-sm font-medium"
                        title="Move this folder to another folder"
                      >
                        <FolderInput size={17} className="mr-1.5 text-church-600" /> Move Folder
                      </button>
                    )}
                    <button 
                      onClick={() => setIsAddingFolder(true)}
                      className="flex items-center px-4 py-2 bg-church-600 text-white rounded-lg hover:bg-church-700 transition shadow-sm"
                    >
                      <FolderPlus size={18} className="mr-2" /> {t.gallery.newFolder}
                    </button>
                    <button 
                      onClick={() => {
                        setItemType(currentCategory === 'Videos' ? 'video' : 'photo');
                        setIsAddingItem(true);
                      }}
                      className="flex items-center px-4 py-2 bg-white text-church-600 border border-church-200 rounded-lg hover:bg-church-50 transition shadow-sm"
                    >
                      <Plus size={18} className="mr-2" /> {currentCategory === 'Videos' ? t.gallery.addVideo : t.gallery.addPhoto}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {loading ? (
              <div className="flex flex-col items-center justify-center py-20">
                <Loader2 className="animate-spin text-church-600 mb-4" size={48} />
                <p className="text-slate-500">{t.gallery.loading}</p>
              </div>
            ) : (
              <>
                {/* Folders */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6 mb-12">
                  {folders.filter(f => (f.parentId || null) === (currentFolderId || null)).map((folder) => (
                    <Link 
                      key={folder.id}
                      to={`/gallery/${currentCategoryPath}/${folder.id}`}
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
                        <div className="absolute top-2 right-2 flex items-center space-x-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity z-10">
                          <button
                            type="button"
                            onClick={(e) => openMoveFolderModal(folder, e)}
                            className="p-1.5 bg-white/95 text-church-600 hover:bg-church-50 rounded-full shadow-sm border border-slate-200/80 transition"
                            title="Move folder to another folder"
                          >
                            <FolderInput size={14} />
                          </button>
                          <button 
                            type="button"
                            onClick={(e) => handleDeleteFolder(folder.id, e)}
                            className="p-1.5 bg-white/95 text-red-500 hover:bg-red-50 rounded-full shadow-sm border border-slate-200/80 transition"
                            title="Delete folder"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                    </Link>
                  ))}
                  
                  {folders.filter(f => (f.parentId || null) === (currentFolderId || null)).length === 0 && !currentFolderId && (
                    <div className="col-span-full py-12 text-center bg-white rounded-2xl border-2 border-dashed border-slate-200">
                      <Folder size={48} className="mx-auto text-slate-300 mb-3" />
                      <p className="text-slate-500">{t.gallery.noFolders}</p>
                      {isAdmin && <p className="text-sm text-church-600 mt-2">Click "{t.gallery.newFolder}" to get started.</p>}
                    </div>
                  )}
                </div>

                {/* Items (Photos) */}
                {isAdmin && items.length > 1 && (
                  <p className="text-xs text-slate-600 mb-3 flex items-center gap-1">
                    <span className="font-bold text-church-600">Admin Tip:</span>
                    <span>Use the</span>
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-white text-church-700 border border-church-300 rounded font-bold text-[11px]">
                      <GripVertical size={12} /> Drag
                    </span>
                    <span>handle on any item to reorder.</span>
                  </p>
                )}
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
                        <div className="col-span-full py-12 text-center bg-white rounded-2xl border-2 border-dashed border-slate-200">
                          {currentCategory === 'Videos' ? <Youtube size={48} className="mx-auto text-slate-300 mb-3" /> : <ImageIcon size={48} className="mx-auto text-slate-300 mb-3" />}
                          <p className="text-slate-500">{t.gallery.noItems}</p>
                          {isAdmin && <p className="text-sm text-church-600 mt-2">Click "Add {currentCategory === 'Videos' ? t.gallery.addVideo : t.gallery.addPhoto}" to upload content.</p>}
                        </div>
                      )}
                    </div>
                  </SortableContext>
                </DndContext>
              </>
            )}
          </div>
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
                <h3 className="text-xl font-bold">{t.gallery.editDetails}</h3>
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
                    className="w-full px-4 py-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-church-500 focus:border-transparent outline-none transition"
                    placeholder="Enter caption"
                  />
                </div>
                {editingItem.videoUrl !== undefined && (
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-1">YouTube URL</label>
                    <input 
                      type="url" 
                      value={editingItem.videoUrl || ''}
                      onChange={(e) => setEditingItem({ ...editingItem, videoUrl: e.target.value })}
                      className="w-full px-4 py-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-church-500 focus:border-transparent outline-none transition"
                      placeholder="https://www.youtube.com/watch?v=..."
                    />
                  </div>
                )}
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Date</label>
                  <input 
                    type="date" 
                    required
                    value={editingItem.date}
                    onChange={(e) => setEditingItem({ ...editingItem, date: e.target.value })}
                    className="w-full px-4 py-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-church-500 focus:border-transparent outline-none transition"
                  />
                </div>
                
                <div className="flex space-x-3 pt-4">
                  <button 
                    type="button"
                    onClick={() => setIsEditingItem(false)}
                    className="flex-1 px-4 py-3 border border-slate-200 text-slate-600 rounded-lg font-bold hover:bg-slate-50 transition"
                  >
                    {t.gallery.cancel}
                  </button>
                  <button 
                    type="submit"
                    className="flex-1 px-4 py-3 bg-church-600 text-white rounded-lg font-bold hover:bg-church-700 transition flex items-center justify-center shadow-md"
                  >
                    <Save size={20} className="mr-2" /> {t.gallery.saveChanges}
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
                    className="w-full border border-slate-300 rounded-lg p-3 focus:ring-2 focus:ring-church-500 focus:border-church-500 outline-none transition"
                    placeholder="e.g. Sunday School 2024"
                    value={folderForm.name}
                    onChange={e => setFolderForm({...folderForm, name: e.target.value})}
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Date</label>
                  <input 
                    required
                    type="date"
                    className="w-full border border-slate-300 rounded-lg p-3 focus:ring-2 focus:ring-church-500 focus:border-church-500 outline-none transition"
                    value={folderForm.date}
                    onChange={e => setFolderForm({...folderForm, date: e.target.value})}
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Description (Optional)</label>
                  <textarea 
                    className="w-full border border-slate-300 rounded-lg p-3 focus:ring-2 focus:ring-church-500 focus:border-church-500 outline-none transition h-24"
                    placeholder="Brief description of the folder contents..."
                    value={folderForm.description || ''}
                    onChange={e => setFolderForm({...folderForm, description: e.target.value})}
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
                <h3 className="text-lg font-bold">Add New {itemType === 'photo' ? 'Photo' : itemType === 'video' ? 'Video' : 'Drive Link'}</h3>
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
                <button 
                  type="button"
                  onClick={() => setItemType('drive')}
                  className={`flex-1 py-2.5 text-sm font-bold transition ${itemType === 'drive' ? 'text-church-600 border-b-2 border-church-600 bg-church-50/50' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  Drive Link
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
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-church-500 focus:border-church-500 outline-none transition disabled:bg-slate-50"
                        placeholder={`e.g. ${itemType === 'photo' ? 'Group Photo' : itemType === 'video' ? 'Worship Video' : 'Google Drive Folder'}`}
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
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-church-500 focus:border-church-500 outline-none transition disabled:bg-slate-50"
                        value={itemForm.date}
                        onChange={e => setItemForm({...itemForm, date: e.target.value})}
                      />
                    </div>
                  </div>
                  
                  {itemType === 'drive' ? (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Google Drive URL</label>
                      <input 
                        type="url"
                        required
                        disabled={uploading}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-church-500 focus:border-church-500 outline-none transition disabled:bg-slate-50"
                        placeholder="https://drive.google.com/..."
                        value={itemForm.driveUrl || ''}
                        onChange={e => setItemForm({...itemForm, driveUrl: e.target.value})}
                      />
                    </div>
                  ) : itemType === 'photo' ? (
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
                            <p className="text-[11px] text-slate-500">PNG, JPG, GIF up to 10MB each</p>
                          </div>
                        )}
                        
                        {uploading && (
                          <div className="absolute inset-0 bg-white/80 backdrop-blur-[1px] flex flex-col items-center justify-center p-4 z-10">
                            <Loader2 className="animate-spin text-church-600 mb-2" size={28} />
                            <div className="w-full max-w-[200px] bg-slate-200 rounded-full h-2 mb-1">
                              <div 
                                className="bg-church-600 h-2 rounded-full transition-all duration-300" 
                                style={{ width: `${uploadProgress}%` }}
                              ></div>
                            </div>
                            <p className="text-xs font-bold text-church-700">{Math.round(uploadProgress)}% Uploading...</p>
                          </div>
                        )}
                      </div>
                      
                      {selectedFiles.length === 0 && (
                        <div className="mt-2.5">
                          <div className="flex items-center my-2">
                            <div className="flex-1 border-t border-slate-200"></div>
                            <span className="px-2.5 text-[11px] font-bold text-slate-400 uppercase">OR</span>
                            <div className="flex-1 border-t border-slate-200"></div>
                          </div>
                          
                          <label className="block text-xs font-bold text-slate-700 mb-1">Image URL (Direct or Google Drive)</label>
                          <div className="relative">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                              <ExternalLink size={16} className="text-slate-400" />
                            </div>
                            <input 
                              type="url"
                              disabled={uploading}
                              className="w-full border border-slate-300 rounded-lg py-2 pr-3 pl-9 text-sm focus:ring-2 focus:ring-church-500 focus:border-church-500 outline-none transition disabled:bg-slate-50"
                              placeholder="https://example.com/image.jpg"
                              value={itemForm.imageUrl}
                              onChange={e => setItemForm({...itemForm, imageUrl: e.target.value})}
                            />
                          </div>
                          <p className="text-[10px] text-slate-500 mt-1">
                            Tip: You can paste a Google Drive sharing link here.
                          </p>
                        </div>
                      )}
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
                          className="w-full border border-slate-300 rounded-lg pl-9 pr-3 py-2 text-sm focus:ring-2 focus:ring-church-500 focus:border-church-500 outline-none transition"
                          placeholder="https://www.youtube.com/watch?v=..."
                          value={itemForm.videoUrl}
                          onChange={e => setItemForm({...itemForm, videoUrl: e.target.value})}
                        />
                      </div>
                      <p className="text-xs text-slate-500 mt-1">Paste the full YouTube link here.</p>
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
                    className="flex-1 px-4 py-2.5 bg-church-600 text-white rounded-lg font-bold text-sm hover:bg-church-700 transition flex items-center justify-center shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {uploading ? (
                      <>
                        <Loader2 size={16} className="mr-2 animate-spin" />
                        Uploading...
                      </>
                    ) : (
                      <>
                        <Save size={16} className="mr-2" /> {itemType === 'photo' ? 'Add Photo' : itemType === 'video' ? 'Add Video' : 'Add Link'}
                      </>
                    )}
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

        {/* Move Folder Modal */}
        {movingFolder && (
          <div
            className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onClick={() => !movingInProgress && setMovingFolder(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-5 sm:p-6 border-b border-slate-100 flex justify-between items-center bg-church-900 text-white">
                <div className="flex items-center space-x-2.5 min-w-0">
                  <FolderInput size={22} className="text-church-300 shrink-0" />
                  <h3 className="text-lg sm:text-xl font-bold truncate">Move Folder</h3>
                </div>
                <button
                  type="button"
                  disabled={movingInProgress}
                  onClick={() => setMovingFolder(null)}
                  className="text-white/70 hover:text-white transition disabled:opacity-50"
                >
                  <X size={24} />
                </button>
              </div>

              {(() => {
                const pool = allAvailableFolders.length > 0 ? allAvailableFolders : folders;
                const subtreeIds = getSubtreeFolderIds(movingFolder.id, pool);
                const nestedFolderCount = subtreeIds.size - 1;
                const directAndNestedItemCount = allItems.filter(
                  (it) => it.folderId && subtreeIds.has(it.folderId)
                ).length;

                const catFolders = pool.filter(
                  (f) => f.category === moveTargetCategory && !subtreeIds.has(f.id)
                );

                // Build hierarchical options sorted by date (newest first)
                const treeOptions: Array<{ folder: GalleryFolder; depth: number; pathLabel: string }> = [];
                const visited = new Set<string>();
                const appendChildren = (parentId: string | null, depth: number, prefix: string) => {
                  const children = catFolders
                    .filter((f) => (f.parentId || null) === parentId)
                    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
                  for (const child of children) {
                    if (visited.has(child.id)) continue;
                    visited.add(child.id);
                    const fullPath = prefix ? `${prefix} / ${child.name}` : child.name;
                    treeOptions.push({ folder: child, depth, pathLabel: fullPath });
                    appendChildren(child.id, depth + 1, fullPath);
                  }
                };
                appendChildren(null, 0, '');

                // Include any orphaned folders in that category whose parent wasn't found
                for (const f of catFolders) {
                  if (!visited.has(f.id)) {
                    treeOptions.push({ folder: f, depth: 0, pathLabel: f.name });
                  }
                }

                const q = moveFolderSearch.trim().toLowerCase();
                const filteredOptions = q
                  ? treeOptions.filter(
                      (o) =>
                        o.folder.name.toLowerCase().includes(q) ||
                        o.pathLabel.toLowerCase().includes(q)
                    )
                  : treeOptions;

                const currentParent = movingFolder.parentId || null;
                const nextParent = moveTargetParentId || null;
                const isSameLocation =
                  moveTargetCategory === movingFolder.category && nextParent === currentParent;

                return (
                  <form onSubmit={handleConfirmMoveFolder} className="p-5 sm:p-6 space-y-4">
                    <div className="bg-amber-50 border border-amber-200/80 rounded-xl p-3.5">
                      <div className="flex items-center space-x-2 text-slate-900 font-bold text-sm">
                        <Folder size={16} className="text-amber-500 shrink-0" fill="currentColor" fillOpacity={0.25} />
                        <span className="truncate">{movingFolder.name}</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        Moving this folder moves the entire folder
                        {nestedFolderCount > 0 ? `, ${nestedFolderCount} subfolder${nestedFolderCount === 1 ? '' : 's'}` : ''}
                        {directAndNestedItemCount > 0 ? `, and ${directAndNestedItemCount} item${directAndNestedItemCount === 1 ? '' : 's'} inside it` : ' and all contents inside it'}.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                        Target Category
                      </label>
                      <select
                        value={moveTargetCategory}
                        disabled={movingInProgress}
                        onChange={(e) => {
                          const newCat = e.target.value as GalleryFolder['category'];
                          setMoveTargetCategory(newCat);
                          setMoveTargetParentId(
                            newCat === movingFolder.category ? (movingFolder.parentId || null) : null
                          );
                        }}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-800 focus:ring-2 focus:ring-church-500 focus:border-church-500 outline-none bg-white"
                      >
                        {categories.map((cat) => (
                          <option key={cat.path} value={cat.name}>
                            {cat.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                          Destination Folder
                        </label>
                        {loadingMoveFolders && (
                          <span className="text-[11px] text-slate-400 flex items-center">
                            <Loader2 size={12} className="animate-spin mr-1" /> Loading...
                          </span>
                        )}
                      </div>

                      <div className="relative mb-2">
                        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={moveFolderSearch}
                          onChange={(e) => setMoveFolderSearch(e.target.value)}
                          placeholder="Search destination folder..."
                          className="w-full border border-slate-300 rounded-lg pl-9 pr-3 py-2 text-sm focus:ring-2 focus:ring-church-500 focus:border-church-500 outline-none"
                        />
                      </div>

                      <div className="border border-slate-200 rounded-xl max-h-60 overflow-y-auto divide-y divide-slate-100 bg-slate-50/50">
                        <button
                          type="button"
                          disabled={movingInProgress}
                          onClick={() => setMoveTargetParentId(null)}
                          className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between text-sm transition ${
                            moveTargetParentId === null
                              ? 'bg-church-50 text-church-800 font-bold'
                              : 'hover:bg-white text-slate-700'
                          }`}
                        >
                          <div className="flex items-center space-x-2 min-w-0">
                            <Folder size={16} className="text-church-600 shrink-0" />
                            <span className="truncate">Top Level ({moveTargetCategory} Root)</span>
                            {moveTargetCategory === movingFolder.category && currentParent === null && (
                              <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-slate-200 text-slate-600">
                                Current
                              </span>
                            )}
                          </div>
                          {moveTargetParentId === null && (
                            <Check size={16} className="text-church-600 shrink-0" />
                          )}
                        </button>

                        {filteredOptions.map(({ folder: opt, depth }) => {
                          const isSelected = moveTargetParentId === opt.id;
                          const isCurrentParent =
                            moveTargetCategory === movingFolder.category && currentParent === opt.id;
                          const depthPadClasses = ['pl-3.5', 'pl-7', 'pl-11', 'pl-14', 'pl-16'];
                          const padClass = depthPadClasses[Math.min(depth, depthPadClasses.length - 1)];
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={movingInProgress}
                              onClick={() => setMoveTargetParentId(opt.id)}
                              className={`w-full ${padClass} pr-3.5 py-2.5 text-left flex items-center justify-between text-sm transition ${
                                isSelected
                                  ? 'bg-church-50 text-church-800 font-bold'
                                  : 'hover:bg-white text-slate-700'
                              }`}
                            >
                              <div className="flex items-center space-x-2 min-w-0">
                                <Folder
                                  size={15}
                                  className="text-amber-500 shrink-0"
                                  fill="currentColor"
                                  fillOpacity={0.2}
                                />
                                <span className="truncate">{opt.name}</span>
                                <span className="text-[11px] text-slate-400 shrink-0">{opt.date}</span>
                                {isCurrentParent && (
                                  <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 shrink-0">
                                    Current
                                  </span>
                                )}
                              </div>
                              {isSelected && <Check size={16} className="text-church-600 shrink-0" />}
                            </button>
                          );
                        })}

                        {filteredOptions.length === 0 && q && (
                          <div className="px-4 py-4 text-center text-xs text-slate-500">
                            No matching folders found in {moveTargetCategory}.
                          </div>
                        )}
                      </div>
                    </div>

                    {moveError && (
                      <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                        {moveError}
                      </div>
                    )}

                    <div className="flex space-x-3 pt-2">
                      <button
                        type="button"
                        disabled={movingInProgress}
                        onClick={() => setMovingFolder(null)}
                        className="flex-1 px-4 py-2.5 border border-slate-300 rounded-lg font-bold text-slate-700 hover:bg-slate-50 transition disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={movingInProgress || isSameLocation}
                        className="flex-1 px-4 py-2.5 bg-church-600 text-white rounded-lg font-bold hover:bg-church-700 transition flex items-center justify-center shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {movingInProgress ? (
                          <>
                            <Loader2 size={17} className="mr-2 animate-spin" /> Moving...
                          </>
                        ) : (
                          <>
                            <FolderInput size={17} className="mr-2" /> Move Folder
                          </>
                        )}
                      </button>
                    </div>
                  </form>
                );
              })()}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default Gallery;
