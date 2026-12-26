import React, { useState, useEffect } from 'react';
import { X, Menu } from 'lucide-react';

interface SimpleMobileSidebarProps {
  children: React.ReactNode;
  onClose: () => void;
  isOpen: boolean;
  onToggle: () => void;
}

export const SimpleMobileSidebar: React.FC<SimpleMobileSidebarProps> = ({
  children,
  onClose,
  isOpen,
  onToggle
}) => {
  // Handle clicks outside sidebar
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Element;
      const sidebar = document.getElementById('mobile-sidebar');
      const hamburger = document.getElementById('hamburger-menu');
      
      if (sidebar && !sidebar.contains(target) && hamburger && !hamburger.contains(target)) {
        onClose();
      }
    };

    // Use setTimeout to avoid immediate closing
    const timer = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside as EventListener);
    }, 100);

    return () => {
      clearTimeout(timer);
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside as EventListener);
    };
  }, [isOpen, onClose]);

  // Handle escape key
  useEffect(() => {
    if (!isOpen) return;

    const handleEscapeKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleEscapeKey);
    return () => document.removeEventListener('keydown', handleEscapeKey);
  }, [isOpen, onClose]);

  return (
    <>
      {/* Hamburger Menu Button */}
      <div
        id="hamburger-menu"
        className="touch-48 fixed left-3 top-3 z-[1000] flex items-center justify-center rounded-xl p-3 text-white shadow-lg lg:hidden" style={{background:'#0B1F3A'}} aria-label="Open menu"
        onMouseDown={(e) => {
          e.preventDefault();
          onToggle();
        }}
        onClick={(e) => {
          e.preventDefault();
          onToggle();
        }}
      >
        <Menu size={24} />
      </div>

      {/* Overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 z-50 lg:hidden"
          style={{ touchAction: 'manipulation' }}
        />
      )}

      {/* Sidebar */}
      <div
        id="mobile-sidebar"
        className={`fixed top-0 left-0 h-full bg-white shadow-2xl z-50 transition-transform duration-300 ease-in-out lg:hidden ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{ width: '320px', maxWidth: '85vw' }}
      >
        {/* Header with Close Button */}
        <div className="flex items-center justify-between p-4 text-white" style={{background:'#0B1F3A'}}>
          <h2 className="text-lg font-semibold">Menu</h2>
          <div
            className="touch-48 flex cursor-pointer items-center justify-center rounded-full bg-white/10 p-2 hover:bg-white/20" aria-label="Close menu"
            style={{
              minWidth: '40px',
              minHeight: '40px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
            onMouseDown={(e) => {
              e.preventDefault();
              onClose();
            }}
            onClick={(e) => {
              e.preventDefault();
              onClose();
            }}
          >
            <X size={20} />
          </div>
        </div>

        {/* Sidebar Content */}
        <div className="h-full overflow-y-auto overflow-x-hidden pb-20">
          {children}
        </div>
      </div>
    </>
  );
};