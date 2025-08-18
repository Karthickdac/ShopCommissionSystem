import React, { useEffect } from 'react';
import { X, Menu } from 'lucide-react';

interface MobileSidebarProps {
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  children: React.ReactNode;
}

export const MobileSidebar: React.FC<MobileSidebarProps> = ({
  isOpen,
  onToggle,
  onClose,
  children
}) => {
  // Add body class to prevent scrolling when sidebar is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'auto';
    }
    
    return () => {
      document.body.style.overflow = 'auto';
    };
  }, [isOpen]);

  return (
    <>
      {/* Hamburger Button - Always visible on mobile */}
      <button
        type="button"
        className="lg:hidden fixed top-4 left-4 z-50 p-3 bg-blue-600 text-white rounded-lg shadow-lg active:bg-blue-700"
        style={{
          minWidth: '52px',
          minHeight: '52px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: '2px solid white',
          fontSize: '0', // Hide any text
          touchAction: 'manipulation'
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          console.log('Hamburger button clicked!');
          onToggle();
        }}
        onMouseDown={(e) => {
          e.preventDefault();
          console.log('Hamburger mousedown');
          onToggle();
        }}
      >
        <Menu size={20} />
      </button>

      {/* Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 z-40 lg:hidden"
          onClick={(e) => {
            e.preventDefault();
            console.log('Backdrop clicked');
            onClose();
          }}
          onMouseDown={(e) => {
            e.preventDefault();
            console.log('Backdrop mousedown');
            onClose();
          }}
          style={{ touchAction: 'manipulation' }}
        />
      )}

      {/* Sidebar */}
      <div
        className={`fixed top-0 left-0 h-full bg-white shadow-xl z-50 transition-transform duration-300 lg:hidden ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{ 
          width: '300px', 
          maxWidth: '80vw',
          overflowY: 'auto',
          WebkitOverflowScrolling: 'touch'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <div className="p-4 bg-blue-600 text-white flex justify-between items-center">
          <h2 className="text-lg font-semibold">Menu</h2>
          <button
            type="button"
            className="p-2 bg-red-500 hover:bg-red-600 rounded-full text-white active:bg-red-700"
            style={{
              minWidth: '40px',
              minHeight: '40px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px solid white',
              touchAction: 'manipulation'
            }}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              console.log('Close button clicked!');
              onClose();
            }}
            onMouseDown={(e) => {
              e.preventDefault();
              console.log('Close mousedown');
              onClose();
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="p-0">
          {children}
        </div>
      </div>
    </>
  );
};