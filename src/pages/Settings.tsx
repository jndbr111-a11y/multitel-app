import { Save, Bell, Globe, Shield, Database, Loader2, Tag as TagIcon, Plus, Trash2, Search, FileText } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { clearDB, Tag, getTags, saveTag, deleteTag, MeetingTemplate, getTemplates, deleteTemplate } from '../services/db';
import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from '../lib/i18n';

export default function Settings() {
  const { 
    notifications, 
    autoRecord, 
    language, 
    storage, 
    updateSettings 
  } = useSettings();
  
  const [isClearing, setIsClearing] = useState(false);
  const [tags, setTags] = useState<Tag[]>([]);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState('#3b82f6'); // Default blue-500
  const [tagSearch, setTagSearch] = useState('');

  // Template State
  const [templates, setTemplates] = useState<MeetingTemplate[]>([]);

  const { t } = useTranslation();

  useEffect(() => {
    loadTags();
    loadTemplates();
  }, []);

  const loadTags = async () => {
    const loadedTags = await getTags();
    setTags(loadedTags);
  };

  const loadTemplates = async () => {
    const loadedTemplates = await getTemplates();
    setTemplates(loadedTemplates);
  };

  const filteredTags = tags.filter(tag => 
    tag.name.toLowerCase().includes(tagSearch.toLowerCase())
  );

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTagName.trim()) return;
    
    const newTag: Tag = {
      id: crypto.randomUUID(),
      name: newTagName.trim(),
      color: newTagColor
    };
    
    await saveTag(newTag);
    setNewTagName('');
    setNewTagColor('#3b82f6');
    loadTags();
  };

  const handleDeleteTag = async (id: string) => {
    if (confirm(t('delete_tag_confirm' as any))) {
      await deleteTag(id);
      loadTags();
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    if (confirm(t('delete_template_confirm' as any))) {
      await deleteTemplate(id);
      loadTemplates();
    }
  };

  const handleClearData = async () => {
    if(confirm(t('clear_data_confirm'))) {
      setIsClearing(true);
      try {
        await clearDB();
        localStorage.clear();
        window.location.reload();
      } catch (error) {
        console.error("Failed to clear data:", error);
        alert(t('clear_data_error'));
        setIsClearing(false);
      }
    }
  };

  const sectionVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0 }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <h1 className="text-2xl font-bold text-slate-900">{t('settings_title')}</h1>
        <p className="text-slate-500">{t('settings_desc')}</p>
      </motion.div>

      <div className="space-y-6">
        {/* General Settings */}
        <motion.div 
          variants={sectionVariants}
          initial="hidden"
          animate="visible"
          transition={{ delay: 0.1 }}
          className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6"
        >
          <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
            <Globe className="w-5 h-5 text-blue-500" />
            {t('language_region')}
          </h2>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">{t('default_language')}</label>
              <select 
                value={language}
                onChange={(e) => updateSettings({ language: e.target.value as 'en' | 'af' })}
                className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="en">English (South Africa)</option>
                <option value="af">Afrikaans</option>
              </select>
            </div>
          </div>
        </motion.div>

        {/* Notifications */}
        <motion.div 
          variants={sectionVariants}
          initial="hidden"
          animate="visible"
          transition={{ delay: 0.2 }}
          className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6"
        >
          <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
            <Bell className="w-5 h-5 text-amber-500" />
            {t('notifications')}
          </h2>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium text-slate-900">{t('meeting_alerts')}</p>
                <p className="text-sm text-slate-500">{t('meeting_alerts_desc')}</p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={notifications} 
                  onChange={(e) => updateSettings({ notifications: e.target.checked })} 
                  className="sr-only peer" 
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
              </label>
            </div>
          </div>
        </motion.div>

        {/* Tag Management */}
        <motion.div 
          variants={sectionVariants}
          initial="hidden"
          animate="visible"
          transition={{ delay: 0.25 }}
          className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6"
        >
          <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
            <TagIcon className="w-5 h-5 text-indigo-500" />
            {t('tag_management' as any)}
          </h2>
          <p className="text-sm text-slate-500 mb-4">{t('tags_desc' as any)}</p>
          
          <form onSubmit={handleAddTag} className="flex gap-2 mb-6">
            <input
              type="text"
              value={newTagName}
              onChange={(e) => setNewTagName(e.target.value)}
              placeholder={t('tag_name' as any)}
              className="flex-1 px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
            <input
              type="color"
              value={newTagColor}
              onChange={(e) => setNewTagColor(e.target.value)}
              className="h-10 w-10 p-1 border border-slate-200 rounded-lg cursor-pointer"
              title={t('tag_color' as any)}
            />
            <button
              type="submit"
              disabled={!newTagName.trim()}
              className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              {t('add_tag' as any)}
            </button>
          </form>

          <div className="mb-4 relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={tagSearch}
              onChange={(e) => setTagSearch(e.target.value)}
              placeholder={t('search_tags' as any) || "Search tags..."}
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none text-sm"
            />
          </div>

          <div className="space-y-2">
            {tags.length === 0 ? (
              <p className="text-slate-400 text-sm italic">{t('no_tags' as any)}</p>
            ) : filteredTags.length === 0 ? (
              <p className="text-slate-400 text-sm italic">{t('no_tags_found' as any) || "No tags found matching your search."}</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {filteredTags.map(tag => (
                  <div 
                    key={tag.id} 
                    className="flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium text-white shadow-sm"
                    style={{ backgroundColor: tag.color }}
                  >
                    <span>{tag.name}</span>
                    <button
                      onClick={() => handleDeleteTag(tag.id)}
                      className="hover:bg-black/20 rounded-full p-0.5 transition-colors"
                      title={t('delete' as any)}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </motion.div>

        {/* Template Management */}
        <motion.div 
          variants={sectionVariants}
          initial="hidden"
          animate="visible"
          transition={{ delay: 0.28 }}
          className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6"
        >
          <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
            <FileText className="w-5 h-5 text-teal-500" />
            {t('template_management' as any)}
          </h2>
          <p className="text-sm text-slate-500 mb-4">{t('templates_desc' as any)}</p>
          
          <div className="bg-teal-50 text-teal-800 text-sm p-3 rounded-lg mb-6 border border-teal-100">
            To create a new template, configure a meeting in the <strong>Recorder</strong> page and click "Save as Template".
          </div>

          <div className="space-y-3">
            {templates.length === 0 ? (
              <p className="text-slate-400 text-sm italic">{t('no_templates' as any)}</p>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {templates.map(template => (
                  <div 
                    key={template.id} 
                    className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-100"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-white rounded-full flex items-center justify-center border border-slate-200 text-slate-500">
                        <FileText className="w-4 h-4" />
                      </div>
                      <span className="font-medium text-slate-700">{template.name}</span>
                    </div>
                    <button
                      onClick={() => handleDeleteTemplate(template.id)}
                      className="text-slate-400 hover:text-red-500 hover:bg-red-50 p-2 rounded-lg transition-colors"
                      title={t('delete' as any)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </motion.div>

        {/* Storage & Security */}
        <motion.div 
          variants={sectionVariants}
          initial="hidden"
          animate="visible"
          transition={{ delay: 0.3 }}
          className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6"
        >
          <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
            <Shield className="w-5 h-5 text-emerald-500" />
            {t('security_storage')}
          </h2>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">{t('storage_location')}</label>
              <select 
                value={storage}
                onChange={(e) => updateSettings({ storage: e.target.value as 'local' | 'cloud' })}
                className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="local">{t('storage_local')}</option>
                <option value="cloud">{t('storage_cloud')}</option>
              </select>
            </div>
            <div className="pt-4 border-t border-slate-100">
              <motion.button 
                whileHover={{ scale: 1.02, color: "#ef4444" }}
                whileTap={{ scale: 0.98 }}
                onClick={handleClearData}
                disabled={isClearing}
                className="text-red-500 text-sm font-medium hover:underline flex items-center gap-2"
              >
                {isClearing && <Loader2 className="w-4 h-4 animate-spin" />}
                {isClearing ? t('clearing_data') : t('clear_data')}
              </motion.button>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
