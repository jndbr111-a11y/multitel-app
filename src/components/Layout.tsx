import { Link, useLocation, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import React, { useState } from 'react';
import { 
  LayoutDashboard, 
  Mic, 
  FolderOpen, 
  Settings as SettingsIcon, 
  LogOut,
  Menu,
  X,
  FileAudio
} from 'lucide-react';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from '../lib/i18n';

const MotionLink = motion.create(Link);

export default function Layout() {
  const { logout, user } = useAuth();
  const location = useLocation();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const { t } = useTranslation();

  const navItems = [
    { icon: LayoutDashboard, label: t('nav_dashboard'), path: '/' },
    { icon: Mic, label: t('nav_record'), path: '/record' },
    { icon: FileAudio, label: t('nav_transcribe'), path: '/transcribe' },
    { icon: FolderOpen, label: t('nav_files'), path: '/files' },
    { icon: SettingsIcon, label: t('nav_settings'), path: '/settings' },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar Desktop */}
      <aside className="hidden md:flex flex-col w-64 bg-slate-900 text-white fixed h-full z-10">
        <div className="p-6 border-b border-slate-800">
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.5 }}
          >
            <img src="/logo.svg" alt="Multitel Logo" className="h-10 mb-2" />
            <p className="text-xs text-slate-400">Enterprise Edition</p>
          </motion.div>
        </div>
        
        <nav className="flex-1 p-4 space-y-2">
          {navItems.map((item) => (
            <MotionLink
              key={item.path}
              to={item.path}
              whileHover={{ scale: 1.02, x: 5 }}
              whileTap={{ scale: 0.98 }}
              className={cn(
                "flex items-center gap-3 px-4 py-3 rounded-xl transition-colors",
                location.pathname === item.path 
                  ? "bg-blue-600 text-white" 
                  : "text-slate-400 hover:bg-slate-800 hover:text-white"
              )}
            >
              <item.icon className="w-5 h-5" />
              <span className="font-medium">{item.label}</span>
            </MotionLink>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-800">
          <div className="flex items-center gap-3 px-4 py-3">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-sm font-bold">
              {user?.name.charAt(0)}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{user?.name}</p>
              <p className="text-xs text-slate-500 truncate">{user?.role}</p>
            </div>
            <motion.button 
              onClick={logout} 
              whileHover={{ scale: 1.1, color: "#fff" }}
              whileTap={{ scale: 0.9 }}
              className="text-slate-400"
              title={t('nav_logout')}
            >
              <LogOut className="w-5 h-5" />
            </motion.button>
          </div>
        </div>
      </aside>

      {/* Mobile Header */}
      <div className="md:hidden fixed top-0 left-0 right-0 bg-slate-900 text-white z-20 px-4 py-3 flex items-center justify-between">
        <img src="/logo.svg" alt="Multitel Logo" className="h-8" />
        <motion.button 
          whileTap={{ scale: 0.9 }}
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
        >
          {isMobileMenuOpen ? <X /> : <Menu />}
        </motion.button>
      </div>

      {/* Mobile Menu */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="md:hidden fixed top-14 left-0 right-0 bg-slate-800 z-10 border-b border-slate-700"
          >
            <nav className="p-4 space-y-2">
              {navItems.map((item) => (
                <MotionLink
                  key={item.path}
                  to={item.path}
                  onClick={() => setIsMobileMenuOpen(false)}
                  whileTap={{ scale: 0.98 }}
                  className={cn(
                    "flex items-center gap-3 px-4 py-3 rounded-xl transition-colors",
                    location.pathname === item.path 
                      ? "bg-blue-600 text-white" 
                      : "text-slate-400 hover:bg-slate-700 hover:text-white"
                  )}
                >
                  <item.icon className="w-5 h-5" />
                  <span className="font-medium">{item.label}</span>
                </MotionLink>
              ))}
              <motion.button 
                onClick={logout}
                whileTap={{ scale: 0.98 }}
                className="flex items-center gap-3 px-4 py-3 rounded-xl text-red-400 hover:bg-slate-700 w-full text-left"
              >
                <LogOut className="w-5 h-5" />
                <span className="font-medium">{t('nav_logout')}</span>
              </motion.button>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <main className="flex-1 md:ml-64 p-4 md:p-8 mt-14 md:mt-0 overflow-y-auto h-screen">
        <div className="max-w-6xl mx-auto">
          <Outlet />
          <div className="mt-8 text-center text-xs text-slate-400">
            <p>&copy; 2026 Multitel. All rights reserved. Confidential & Proprietary.</p>
          </div>
        </div>
      </main>
    </div>
  );
}
