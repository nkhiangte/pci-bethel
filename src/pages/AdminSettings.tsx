
import React, { useState, useEffect } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { Navigate, Link, useLocation } from 'react-router-dom';
import { Shield, Save, Loader, Upload, Trash2, ArrowLeft, Image as ImageIcon, MapPin, Phone, Mail, Map, Smartphone, BellRing, Plus, CheckCircle } from 'lucide-react';
import { db, storage } from '../services/firebase';
import { LocalNotifications } from '@capacitor/local-notifications';

const INITIAL_CONTACT_DATA = {
  addressLine1: "Bethel Veng, Champhai",
  addressLine2: "Mizoram 796321",
  phone: "+91 98620 12345",
  email: "office@bethelkohhran.pci",
  mapUrl: "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d11111.96502726909!2d93.32881935!3d23.47795035!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x374c5b850f896b29%3A0x59635515cb423e25!2sChamphai%20Bethel%20Presbyterian%20Church!5e1!3m2!1sen!2sin!4v1767936549517!5m2!1sen!2sin"
};

const INITIAL_APP_UPDATE_DATA = {
  latestVersionCode: 42,
  latestVersionName: "3.12.0",
  updateUrl: "https://play.google.com/store/apps/details?id=com.pcibethel.app",
  updateMessage: "Siampa hian App hmelhmang a tlem a thalo leh a chhung thu kuttia phek chet vel te, thuziak phek danga in split chungchang te, a phek zoom theihna te leh hriattirna/announcement danga buaina a awmte a rawn tidam rualin kan rawn update a ni. Khawngaihin update rawh le.",
  isUpdateRequired: false
};

const AdminSettings: React.FC = () => {
  const { t } = useLanguage();
  const { isAdmin, currentUser } = useAuth();
  const location = useLocation();
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [logoUrl, setLogoUrl] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [contactData, setContactData] = useState(INITIAL_CONTACT_DATA);
  const [appUpdateData, setAppUpdateData] = useState(INITIAL_APP_UPDATE_DATA);
  const [testNotificationSent, setTestNotificationSent] = useState(false);

  useEffect(() => {
    const fetchSettings = async () => {
      if (!db || !db.collection) {
        setLoading(false);
        return;
      }
      try {
        const [churchDoc, contactDoc, appUpdateDoc] = await Promise.all([
          db.collection('settings').doc('church').get(),
          db.collection('settings').doc('contact').get(),
          db.collection('settings').doc('appUpdate').get()
        ]);
        
        if (churchDoc.exists) {
          setLogoUrl(churchDoc.data()?.logoUrl || '');
        }

        if (contactDoc.exists) {
          setContactData({ ...INITIAL_CONTACT_DATA, ...contactDoc.data() });
        }

        if (appUpdateDoc.exists) {
          setAppUpdateData({ ...INITIAL_APP_UPDATE_DATA, ...appUpdateDoc.data() });
        }
      } catch (e) {
        console.error("Error fetching settings:", e);
      }
      setLoading(false);
    };
    fetchSettings();
  }, []);

  // Auto scroll to target hash (e.g. #app-update)
  useEffect(() => {
    if (!loading && location.hash) {
      setTimeout(() => {
        const elem = document.querySelector(location.hash);
        if (elem) {
          elem.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 100);
    }
  }, [loading, location.hash]);

  if (!currentUser) return <Navigate to="/login" />;
  if (!isAdmin) return <Navigate to="/" />;

  const handleTestNotification = async () => {
    try {
      // 1. Capacitor notification test
      const perms = await LocalNotifications.checkPermissions();
      let status = perms.display;
      if (status !== 'granted') {
        const req = await LocalNotifications.requestPermissions();
        status = req.display;
      }
      if (status === 'granted') {
        await LocalNotifications.schedule({
          notifications: [
            {
              title: 'Play Store-ah App Update Thar A Awm e (Test)',
              body: `Version ${appUpdateData.latestVersionName} hi Google Play Store-ah download/update theih a ni tawh e.`,
              id: 9998,
              schedule: { at: new Date(Date.now() + 500) },
              sound: 'default',
              channelId: 'app_updates'
            }
          ]
        });
      }
    } catch (e) {
      console.log("Capacitor local notification fallback to Web Notification API:", e);
    }

    // 2. Web browser notification test
    try {
      if ('Notification' in window) {
        if (Notification.permission === 'granted') {
          new Notification('Champhai Bethel: App Update Thar A Awm e (Test)', {
            body: `Version ${appUpdateData.latestVersionName} hi Google Play Store-ah download theih a ni tawh e.`,
            icon: 'https://i.ibb.co/mVw3Ftpw/PCI-logo.png'
          });
        } else {
          const perm = await Notification.requestPermission();
          if (perm === 'granted') {
            new Notification('Champhai Bethel: App Update Thar A Awm e (Test)', {
              body: `Version ${appUpdateData.latestVersionName} hi Google Play Store-ah download theih a ni tawh e.`,
              icon: 'https://i.ibb.co/mVw3Ftpw/PCI-logo.png'
            });
          }
        }
      }
    } catch (e) {}

    setTestNotificationSent(true);
    setTimeout(() => setTestNotificationSent(false), 4000);
  };

  const handleSave = async () => {
    if (!db || !db.collection) return;
    setIsSaving(true);
    try {
      let finalLogoUrl = logoUrl;

      if (logoFile) {
        setIsUploading(true);
        const storageRef = storage.ref(`church_logos/main_logo_${Date.now()}`);
        await storageRef.put(logoFile);
        finalLogoUrl = await storageRef.getDownloadURL();
        setIsUploading(false);
      }

      await Promise.all([
        db.collection('settings').doc('church').set({
          logoUrl: finalLogoUrl,
          updatedAt: new Date().toISOString(),
          updatedBy: currentUser.uid
        }, { merge: true }),
        db.collection('settings').doc('contact').set({
          ...contactData,
          updatedAt: new Date().toISOString(),
          updatedBy: currentUser.uid
        }, { merge: true }),
        db.collection('settings').doc('appUpdate').set({
          ...appUpdateData,
          latestVersionCode: Number(appUpdateData.latestVersionCode),
          updatedAt: new Date().toISOString(),
          updatedBy: currentUser.uid
        }, { merge: true })
      ]);

      setLogoUrl(finalLogoUrl);
      setLogoFile(null);
      alert("Settings saved successfully! App users will receive update notifications.");
    } catch (error) {
      console.error("Error saving settings:", error);
      alert("Failed to save settings.");
    }
    setIsSaving(false);
  };

  const handleDeleteLogo = async () => {
    if (!window.confirm("Are you sure you want to delete the current logo?")) return;
    setIsSaving(true);
    try {
      await db.collection('settings').doc('church').update({
        logoUrl: ''
      });
      setLogoUrl('');
      alert("Logo deleted successfully.");
    } catch (error) {
      console.error("Error deleting logo:", error);
      alert("Failed to delete logo.");
    }
    setIsSaving(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader className="animate-spin text-church-600 w-10 h-10" />
      </div>
    );
  }

  return (
    <div className="bg-slate-50 min-h-screen py-12">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link to="/admin" className="p-2 hover:bg-white rounded-full transition text-slate-500">
              <ArrowLeft size={20} />
            </Link>
            <div>
              <h1 className="text-3xl font-serif font-bold text-church-900">{t.admin.churchSettings}</h1>
              <p className="text-slate-500 text-xs sm:text-sm mt-0.5">Manage logo, contact details, and Play Store Android app updates</p>
            </div>
          </div>
          <button 
            onClick={handleSave} 
            disabled={isSaving || isUploading}
            className="flex items-center px-6 py-2 bg-church-600 text-white rounded-lg hover:bg-church-700 transition shadow-sm font-bold disabled:opacity-50"
          >
            {isSaving ? <Loader className="animate-spin w-4 h-4 mr-2" /> : <Save size={18} className="mr-2" />}
            {t.fellowship.save}
          </button>
        </div>

        {/* Quick Section Navigation */}
        <div className="flex items-center gap-2 mb-6 overflow-x-auto pb-1">
          <a 
            href="#logo-section" 
            className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-church-50 hover:text-church-700 hover:border-church-300 transition flex items-center gap-1.5 whitespace-nowrap shadow-xs"
          >
            <ImageIcon size={14} /> Church Logo
          </a>
          <a 
            href="#contact-section" 
            className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-church-50 hover:text-church-700 hover:border-church-300 transition flex items-center gap-1.5 whitespace-nowrap shadow-xs"
          >
            <MapPin size={14} /> Contact Information
          </a>
          <a 
            href="#app-update" 
            className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-teal-50 border border-teal-200 text-teal-800 hover:bg-teal-100 transition flex items-center gap-1.5 whitespace-nowrap shadow-xs"
          >
            <Smartphone size={14} className="text-teal-600" /> Play Store App Update Settings
          </a>
        </div>

        <div className="space-y-6">
          <div id="logo-section" className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="p-8 border-b border-slate-100">
              <h2 className="text-xl font-bold text-slate-800 mb-2 flex items-center">
                <ImageIcon className="mr-2 text-church-600" /> {t.admin.logo}
              </h2>
              <p className="text-slate-500 text-sm">{t.admin.logoNote}</p>
            </div>

            <div className="p-8 space-y-8">
              <div className="flex flex-col md:flex-row items-center gap-8">
                <div className="w-32 h-32 rounded-2xl bg-slate-100 border-2 border-dashed border-slate-300 flex items-center justify-center overflow-hidden relative group">
                  {logoFile ? (
                    <img src={URL.createObjectURL(logoFile)} alt="Preview" className="w-full h-full object-contain p-2" />
                  ) : logoUrl ? (
                    <img src={logoUrl} alt="Church Logo" className="w-full h-full object-contain p-2" referrerPolicy="no-referrer" />
                  ) : (
                    <ImageIcon size={40} className="text-slate-300" />
                  )}
                  {(logoUrl || logoFile) && (
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                      <button 
                        onClick={() => {
                          if (logoFile) setLogoFile(null);
                          else handleDeleteLogo();
                        }}
                        className="p-2 bg-red-600 text-white rounded-full hover:bg-red-700 transition"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex-1 space-y-4">
                  <div className="relative">
                    <input 
                      type="file" 
                      id="logo-upload"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
                    />
                    <label 
                      htmlFor="logo-upload"
                      className="flex items-center justify-center px-6 py-3 border-2 border-dashed border-church-200 rounded-xl cursor-pointer hover:bg-church-50 transition group"
                    >
                      <Upload size={20} className="mr-2 text-church-400 group-hover:text-church-600" />
                      <span className="text-sm font-bold text-church-700">{t.admin.uploadLogo}</span>
                    </label>
                  </div>
                  <p className="text-xs text-slate-400 text-center md:text-left">
                    Recommended: Square PNG or SVG with transparent background.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div id="contact-section" className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="p-8 border-b border-slate-100">
              <h2 className="text-xl font-bold text-slate-800 mb-2 flex items-center">
                <MapPin className="mr-2 text-church-600" /> Contact Information
              </h2>
              <p className="text-slate-500 text-sm">Update the contact details displayed across the website and footer.</p>
            </div>

            <div className="p-8 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2">Address Line 1</label>
                  <input 
                    type="text" 
                    value={contactData.addressLine1}
                    onChange={e => setContactData({...contactData, addressLine1: e.target.value})}
                    className="w-full border-slate-300 rounded-lg p-3 border outline-none focus:ring-2 focus:ring-church-500"
                    placeholder="e.g., Bethel Veng, Champhai"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2">Address Line 2</label>
                  <input 
                    type="text" 
                    value={contactData.addressLine2}
                    onChange={e => setContactData({...contactData, addressLine2: e.target.value})}
                    className="w-full border-slate-300 rounded-lg p-3 border outline-none focus:ring-2 focus:ring-church-500"
                    placeholder="e.g., Mizoram 796321"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2">Phone Number</label>
                  <input 
                    type="text" 
                    value={contactData.phone}
                    onChange={e => setContactData({...contactData, phone: e.target.value})}
                    className="w-full border-slate-300 rounded-lg p-3 border outline-none focus:ring-2 focus:ring-church-500"
                    placeholder="e.g., +91 98620 12345"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2">Email Address</label>
                  <input 
                    type="email" 
                    value={contactData.email}
                    onChange={e => setContactData({...contactData, email: e.target.value})}
                    className="w-full border-slate-300 rounded-lg p-3 border outline-none focus:ring-2 focus:ring-church-500"
                    placeholder="e.g., office@bethelkohhran.pci"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-sm font-semibold text-slate-700 mb-2">Google Maps Embed URL</label>
                  <textarea 
                    value={contactData.mapUrl}
                    onChange={e => setContactData({...contactData, mapUrl: e.target.value})}
                    className="w-full border-slate-300 rounded-lg p-3 border outline-none focus:ring-2 focus:ring-church-500 h-24"
                    placeholder="<iframe src='...'>...</iframe> or just the HTTPS URL"
                  />
                  <p className="text-xs text-slate-500 mt-2">Paste the 'src' URL from Google Maps Embed. This points to the map display on the contact page.</p>
                </div>
              </div>
            </div>
          </div>

          {/* Play Store Update Notification Card */}
          <div id="app-update" className="bg-white rounded-2xl shadow-sm border-2 border-teal-500/40 overflow-hidden ring-4 ring-teal-50">
            <div className="p-8 border-b border-teal-100 bg-gradient-to-r from-teal-50/50 to-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-teal-100 text-teal-800 text-[11px] font-bold uppercase tracking-wider mb-2">
                  Android Play Store
                </div>
                <h2 className="text-xl font-bold text-slate-800 mb-1 flex items-center">
                  <Smartphone className="mr-2 text-teal-600" /> Play Store Update Notification
                </h2>
                <p className="text-slate-500 text-sm">Notify all members with a push alert and in-app popup whenever a new version is released on Google Play Store.</p>
              </div>
              <button
                type="button"
                onClick={handleTestNotification}
                className="inline-flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition border border-slate-200 shrink-0 shadow-sm"
              >
                {testNotificationSent ? (
                  <>
                    <CheckCircle className="w-4 h-4 text-emerald-600" />
                    <span>Notification Sent!</span>
                  </>
                ) : (
                  <>
                    <BellRing className="w-4 h-4 text-church-600" />
                    <span>Test Notification</span>
                  </>
                )}
              </button>
            </div>

            <div className="p-8 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-sm font-semibold text-slate-700">Latest Version Code (Android Build)</label>
                    <button
                      type="button"
                      onClick={() => setAppUpdateData({
                        ...appUpdateData,
                        latestVersionCode: (Number(appUpdateData.latestVersionCode) || 0) + 1
                      })}
                      className="text-xs font-bold text-church-600 hover:text-church-700 flex items-center gap-0.5 bg-church-50 px-2 py-0.5 rounded"
                      title="Increment version code by 1"
                    >
                      <Plus size={12} /> Auto +1
                    </button>
                  </div>
                  <input 
                    type="number" 
                    value={appUpdateData.latestVersionCode}
                    onChange={e => setAppUpdateData({...appUpdateData, latestVersionCode: parseInt(e.target.value) || 0})}
                    className="w-full border-slate-300 rounded-lg p-3 border outline-none focus:ring-2 focus:ring-church-500 font-mono font-bold text-slate-800"
                    placeholder="e.g., 19"
                  />
                  <p className="text-xs text-slate-400 mt-1.5">
                    Android build version code in Play Store. When this number exceeds a user's installed version, they receive the update notification.
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2">Latest Version Name</label>
                  <input 
                    type="text" 
                    value={appUpdateData.latestVersionName}
                    onChange={e => setAppUpdateData({...appUpdateData, latestVersionName: e.target.value})}
                    className="w-full border-slate-300 rounded-lg p-3 border outline-none focus:ring-2 focus:ring-church-500 font-mono font-bold text-slate-800"
                    placeholder="e.g., 1.9"
                  />
                  <p className="text-xs text-slate-400 mt-1.5">
                    User-facing version title shown in the prompt (e.g. "1.9").
                  </p>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-sm font-semibold text-slate-700 mb-2">Google Play Store URL</label>
                  <input 
                    type="text" 
                    value={appUpdateData.updateUrl}
                    onChange={e => setAppUpdateData({...appUpdateData, updateUrl: e.target.value})}
                    className="w-full border-slate-300 rounded-lg p-3 border outline-none focus:ring-2 focus:ring-church-500"
                    placeholder="https://play.google.com/store/apps/details?id=com.pcibethel.app"
                  />
                  <p className="text-xs text-slate-400 mt-1">Direct Google Play Store link that opens when users tap "Update Now".</p>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-sm font-semibold text-slate-700 mb-2">Update Message / What's New (Mizo or English)</label>
                  <textarea 
                    value={appUpdateData.updateMessage}
                    onChange={e => setAppUpdateData({...appUpdateData, updateMessage: e.target.value})}
                    className="w-full border-slate-300 rounded-lg p-3 border outline-none focus:ring-2 focus:ring-church-500 h-24 text-sm leading-relaxed"
                    placeholder="Describe the new features and fixes in this version..."
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="flex items-center gap-3 cursor-pointer bg-slate-50 p-4 rounded-xl border border-slate-100">
                    <input 
                      type="checkbox" 
                      checked={appUpdateData.isUpdateRequired}
                      onChange={e => setAppUpdateData({...appUpdateData, isUpdateRequired: e.target.checked})}
                      className="w-5 h-5 text-church-600 border-slate-300 rounded focus:ring-church-500 transition cursor-pointer"
                    />
                    <div>
                      <span className="text-sm font-bold text-slate-700 block select-none">Force Update (Critical Update)</span>
                      <span className="text-xs text-slate-500 select-none">If checked, users must update on Google Play Store before they can proceed with the app.</span>
                    </div>
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};

export default AdminSettings;

