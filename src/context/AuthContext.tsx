import React, { createContext, useContext, useState, useEffect } from 'react';

interface AuthContextType {
  isAuthenticated: boolean;
  login: (pin: string) => boolean;
  logout: () => void;
  user: { name: string; role: string } | null;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState<{ name: string; role: string } | null>(null);

  useEffect(() => {
    // Check local storage for session persistence
    const storedAuth = localStorage.getItem('multitel_auth');
    if (storedAuth === 'true') {
      setIsAuthenticated(true);
      setUser({ name: 'Theunis de Beer', role: 'CEO' });
    }
  }, []);

  const login = (pin: string) => {
    // Demo PIN: 1234
    if (pin === '1234') {
      setIsAuthenticated(true);
      setUser({ name: 'Theunis de Beer', role: 'CEO' });
      localStorage.setItem('multitel_auth', 'true');
      return true;
    }
    return false;
  };

  const logout = () => {
    setIsAuthenticated(false);
    setUser(null);
    localStorage.removeItem('multitel_auth');
  };

  return (
    <AuthContext.Provider value={{ isAuthenticated, login, logout, user }}>
      {children}
    </AuthContext.Provider>
  );
};
