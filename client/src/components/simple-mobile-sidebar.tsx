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
        console.log('Clicked outside sidebar, closing...');
        onClose();
      }
    };

    // Use setTimeout to avoid immediate closing
    const timer = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside);
    }, 100);

    return () => {
      clearTimeout(timer);
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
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
        className="lg:hidden p-3 cursor-pointer bg-blue-500 text-white rounded-lg shadow-lg"
        style={{
          position: 'fixed',
          top: '20px',
          left: '20px',
          zIndex: 1000,
          minWidth: '50px',
          minHeight: '50px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}
        onMouseDown={(e) => {
          e.preventDefault();
          console.log('Hamburger clicked via mousedown');
          onToggle();
        }}
        onClick={(e) => {
          e.preventDefault();
          console.log('Hamburger clicked via click');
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
        <div className="bg-blue-600 text-white p-4 flex justify-between items-center">
          <h2 className="text-lg font-semibold">Menu</h2>
          <div
            className="cursor-pointer bg-blue-500 hover:bg-blue-400 rounded-full p-2"
            style={{
              minWidth: '40px',
              minHeight: '40px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
            onMouseDown={(e) => {
              e.preventDefault();
              console.log('Close button clicked via mousedown');
              onClose();
            }}
            onClick={(e) => {
              e.preventDefault();
              console.log('Close button clicked via click');
              onClose();
            }}
          >
            <X size={20} />
          </div>
        </div>

        {/* Sidebar Content */}
        <div className="overflow-y-auto h-full pb-20">
          {children}
        </div>
      </div>
    </>
  );
};