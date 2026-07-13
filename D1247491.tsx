import React, { useState, useEffect, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithCustomToken, signInAnonymously, onAuthStateChanged, signOut, signInWithEmailAndPassword, createUserWithEmailAndPassword } from 'firebase/auth';
import { getFirestore, collection, doc, addDoc, updateDoc, deleteDoc, onSnapshot } from 'firebase/firestore';

// 初始化 Firebase (使用系統注入的全域變數或預設值)
const firebaseConfig = typeof __firebase_config !== 'undefined' 
  ? JSON.parse(__firebase_config) 
  : {
      apiKey: "",
      authDomain: "default-todo-app.firebaseapp.com",
      projectId: "default-todo-app",
      storageBucket: "default-todo-app.appspot.com",
      messagingSenderId: "123456789",
      appId: "1:123456789:web:12345678"
    };

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'realtime-todo-pro';

export default function App() {
  // --- 狀態管理 ---
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingData, setLoadingData] = useState(false);
  const [todos, setTodos] = useState([]);
  
  // 模式與主題
  const [isPublicMode, setIsPublicMode] = useState(false); // false = 私有, true = 公共協作
  const [theme, setTheme] = useState('dark'); // 'light' | 'dark'
  
  // 輸入表單狀態
  const [newTodoText, setNewTodoText] = useState('');
  const [newTodoPriority, setNewTodoPriority] = useState('medium'); // 'high', 'medium', 'low'
  const [newTodoCategory, setNewTodoCategory] = useState('工作'); // '工作', '生活', '學習', '其他'
  const [newTodoDueDate, setNewTodoDueDate] = useState('');
  
  // 篩選與搜尋狀態
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all', 'active', 'completed'
  const [priorityFilter, setPriorityFilter] = useState('all'); // 'all', 'high', 'medium', 'low'
  const [categoryFilter, setCategoryFilter] = useState('all'); // 'all', '工作', '生活', '學習', '其他'
  
  // 編輯模式狀態
  const [editingTodoId, setEditingTodoId] = useState(null);
  const [editingText, setEditingText] = useState('');

  // 登入表單狀態 (當使用者想登出並用特定帳號登入時)
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isRegister, setIsRegister] = useState(false);
  const [authError, setAuthError] = useState('');

  // 氣泡通知 (Toast) 狀態
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

  // 輔助顯示連線狀態
  const [dbConnected, setDbConnected] = useState(false);

  // --- 顯示 Toast 訊息 ---
  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast({ show: false, message: '', type: 'success' });
    }, 3000);
  };

  // --- 複製文字到剪貼簿 ---
  const copyToClipboard = (text) => {
    const el = document.createElement('textarea');
    el.value = text;
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    document.body.removeChild(el);
    showToast("已成功複製 UID 貼至剪貼簿！", "info");
  };

  // --- 1. 初始化驗證 (遵循規則 3) ---
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          // 預設無痛自動匿名登入，讓使用者馬上可玩
          await signInAnonymously(auth);
        }
      } catch (error) {
        console.error("Firebase Auth 初始化錯誤:", error);
        showToast("認證服務初始化失敗，請重新整理網頁", "error");
      }
    };
    
    initAuth();

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
      if (currentUser) {
        showToast(`已成功登入！連線 ID: ${currentUser.uid.slice(0, 6)}...`, "success");
      }
    });

    return () => unsubscribe();
  }, []);

  // --- 2. 實時數據監聽 (遵循規則 1 & 2 & 3) ---
  useEffect(() => {
    if (!user) {
      setTodos([]);
      setDbConnected(false);
      return;
    }

    setLoadingData(true);
    
    // 嚴格遵守規範的路徑規劃
    const colRef = isPublicMode
      ? collection(db, 'artifacts', appId, 'public', 'data', 'todos')
      : collection(db, 'artifacts', appId, 'users', user.uid, 'todos');

    // 建立實時快照監聽
    const unsubscribe = onSnapshot(colRef, (snapshot) => {
      const items = [];
      snapshot.forEach((doc) => {
        items.push({ id: doc.id, ...doc.data() });
      });
      setTodos(items);
      setLoadingData(false);
      setDbConnected(true);
    }, (error) => {
      console.error("Firestore 實時同步發生異常:", error);
      showToast("即時資料流連線失敗：請檢查網路或設定", "error");
      setLoadingData(false);
      setDbConnected(false);
    });

    return () => unsubscribe();
  }, [user, isPublicMode]);

  // --- 3. 處理傳統帳號密碼登入/註冊 ---
  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    if (!email || !password) {
      setAuthError('請填寫完整信箱與密碼');
      return;
    }
    try {
      if (isRegister) {
        await createUserWithEmailAndPassword(auth, email, password);
        showToast("帳號註冊成功並已登入！");
      } else {
        await signInWithEmailAndPassword(auth, email, password);
        showToast("登入成功！");
      }
      setShowAuthModal(false);
      setEmail('');
      setPassword('');
    } catch (err) {
      setAuthError(err.message || '認證程序發生錯誤');
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      showToast("已成功登出", "info");
      // 登出後自動再進行匿名登入以確保使用者仍能正常體驗
      await signInAnonymously(auth);
    } catch (err) {
      showToast("登出失敗", "error");
    }
  };

  // --- 4. 待辦事項 CRUD 操作 ---
  
  // 新增代辦事項
  const handleAddTodo = async (e) => {
    e.preventDefault();
    if (!newTodoText.trim() || !user) return;

    const colRef = isPublicMode
      ? collection(db, 'artifacts', appId, 'public', 'data', 'todos')
      : collection(db, 'artifacts', appId, 'users', user.uid, 'todos');

    const newTodo = {
      text: newTodoText.trim(),
      completed: false,
      priority: newTodoPriority,
      category: newTodoCategory,
      dueDate: newTodoDueDate || null,
      createdAt: Date.now(),
      creatorUid: user.uid,
      creatorName: user.isAnonymous ? "匿名隊友" : (user.email ? user.email.split('@')[0] : "成員")
    };

    try {
      await addDoc(colRef, newTodo);
      setNewTodoText('');
      setNewTodoDueDate('');
      showToast("已成功新增一項代辦！");
    } catch (err) {
      console.error("新增失敗:", err);
      showToast("新增失敗，請確認權限或重試", "error");
    }
  };

  // 切換完成狀態
  const handleToggleComplete = async (todo) => {
    if (!user) return;
    const docRef = isPublicMode
      ? doc(db, 'artifacts', appId, 'public', 'data', 'todos', todo.id)
      : doc(db, 'artifacts', appId, 'users', user.uid, 'todos', todo.id);

    try {
      await updateDoc(docRef, { completed: !todo.completed });
      showToast(todo.completed ? "待辦重啟" : "恭喜完成一項任務！", "info");
    } catch (err) {
      console.error("更新狀態失敗:", err);
    }
  };

  // 開啟編輯狀態
  const startEditing = (todo) => {
    setEditingTodoId(todo.id);
    setEditingText(todo.text);
  };

  // 儲存編輯後內容
  const handleSaveEdit = async (todoId) => {
    if (!editingText.trim() || !user) return;
    const docRef = isPublicMode
      ? doc(db, 'artifacts', appId, 'public', 'data', 'todos', todoId)
      : doc(db, 'artifacts', appId, 'users', user.uid, 'todos', todoId);

    try {
      await updateDoc(docRef, { text: editingText.trim() });
      setEditingTodoId(null);
      showToast("修改待辦內容成功！");
    } catch (err) {
      console.error("修改失敗:", err);
    }
  };

  // 刪除待辦事項
  const handleDeleteTodo = async (todoId) => {
    if (!user) return;
    const docRef = isPublicMode
      ? doc(db, 'artifacts', appId, 'public', 'data', 'todos', todoId)
      : doc(db, 'artifacts', appId, 'users', user.uid, 'todos', todoId);

    try {
      await deleteDoc(docRef);
      showToast("待辦事項已刪除", "info");
    } catch (err) {
      console.error("刪除失敗:", err);
    }
  };

  // 一鍵清除已完成的任務
  const handleClearCompleted = async () => {
    const completedTodos = todos.filter(t => t.completed);
    if (completedTodos.length === 0) return;
    
    showToast(`正在清除 ${completedTodos.length} 項已完成事項...`, "info");
    
    for (const todo of completedTodos) {
      const docRef = isPublicMode
        ? doc(db, 'artifacts', appId, 'public', 'data', 'todos', todo.id)
        : doc(db, 'artifacts', appId, 'users', user.uid, 'todos', todo.id);
      try {
        await deleteDoc(docRef);
      } catch (err) {
        console.error("批次刪除發生錯誤:", err);
      }
    }
  };

  // --- 5. 記憶體中前端交織篩選與排序 (遵循規則 2：不寫複雜 Firestore 查詢) ---
  const filteredAndSortedTodos = todos
    .filter(todo => {
      // 搜尋文字
      const matchesSearch = todo.text.toLowerCase().includes(searchQuery.toLowerCase());
      // 完成狀態
      const matchesStatus = statusFilter === 'all'
        ? true
        : statusFilter === 'completed'
          ? todo.completed
          : !todo.completed;
      // 優先級
      const matchesPriority = priorityFilter === 'all'
        ? true
        : todo.priority === priorityFilter;
      // 分類標籤
      const matchesCategory = categoryFilter === 'all'
        ? true
        : todo.category === categoryFilter;

      return matchesSearch && matchesStatus && matchesPriority && matchesCategory;
    })
    .sort((a, b) => {
      // 未完成在上方，已完成沉到底部；接著按時間由新到舊排序
      if (a.completed !== b.completed) {
        return a.completed ? 1 : -1;
      }
      return b.createdAt - a.createdAt;
    });

  // --- 數據統計分析 ---
  const totalCount = todos.length;
  const completedCount = todos.filter(t => t.completed).length;
  const pendingCount = totalCount - completedCount;
  const completionRate = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  // 優先級與分類統計
  const highPriorityCount = todos.filter(t => !t.completed && t.priority === 'high').length;
  const workCount = todos.filter(t => !t.completed && t.category === '工作').length;
  const lifeCount = todos.filter(t => !t.completed && t.category === '生活').length;
  const studyCount = todos.filter(t => !t.completed && t.category === '學習').length;

  // 輔助顏色轉換
  const getPriorityBadgeColor = (p) => {
    switch (p) {
      case 'high': return 'bg-rose-500/20 text-rose-400 border border-rose-500/30';
      case 'medium': return 'bg-amber-500/20 text-amber-400 border border-amber-500/30';
      case 'low': return 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30';
      default: return 'bg-slate-500/20 text-slate-400 border border-slate-500/30';
    }
  };

  const getCategoryColor = (c) => {
    switch (c) {
      case '工作': return 'bg-blue-500/15 text-blue-400';
      case '生活': return 'bg-teal-500/15 text-teal-400';
      case '學習': return 'bg-purple-500/15 text-purple-400';
      default: return 'bg-indigo-500/15 text-indigo-400';
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col justify-center items-center bg-slate-950 text-white font-sans">
        <div className="relative flex justify-center items-center mb-4">
          <div className="animate-spin rounded-full h-16 w-16 border-t-4 border-b-4 border-violet-500"></div>
          <div className="absolute animate-ping h-8 w-8 rounded-full bg-violet-400 opacity-75"></div>
        </div>
        <h2 className="text-xl font-bold text-violet-300 tracking-wider">正在初始化 Firebase 雲端空間...</h2>
        <p className="text-sm text-slate-400 mt-2">請稍候，系統正安全建立沙盒通道中</p>
      </div>
    );
  }

  return (
    <div className={`min-h-screen font-sans transition-colors duration-300 ${theme === 'dark' ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
      
      {/* 背景裝飾大柔光球 */}
      <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-indigo-500/10 rounded-full blur-[120px] pointer-events-none -z-10 animate-pulse"></div>
      <div className="absolute bottom-10 right-1/4 w-[400px] h-[400px] bg-violet-500/10 rounded-full blur-[120px] pointer-events-none -z-10 animate-pulse" style={{ animationDelay: '2s' }}></div>

      {/* 頂部導覽列 Navbar */}
      <header className={`sticky top-0 z-40 backdrop-blur-md border-b transition-colors duration-300 ${theme === 'dark' ? 'bg-slate-950/80 border-slate-800' : 'bg-white/80 border-slate-200'} px-4 py-3 shadow-lg`}>
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-3">
          
          {/* Logo & 雲端狀態指標 */}
          <div className="flex items-center gap-3">
            <div className="p-2 bg-gradient-to-br from-violet-600 to-indigo-600 rounded-xl shadow-md text-white">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-black bg-clip-text text-transparent bg-gradient-to-r from-violet-400 to-indigo-400 tracking-wide">SyncTodo</h1>
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-400 border border-violet-500/20">PRO</span>
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className={`relative flex h-2 w-2`}>
                  <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${dbConnected ? 'bg-emerald-400' : 'bg-red-400'} opacity-75`}></span>
                  <span className={`relative inline-flex rounded-full h-2 w-2 ${dbConnected ? 'bg-emerald-500' : 'bg-red-500'}`}></span>
                </span>
                <p className="text-[10px] text-slate-400 font-medium tracking-tight">
                  {dbConnected ? 'Firebase 實時雲端資料庫已同步' : '連線中...'}
                </p>
              </div>
            </div>
          </div>

          {/* 右側：主題切換、協作模式與登入控制 */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            
            {/* 深淺色主題切換 */}
            <button 
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className={`p-2 rounded-lg border transition-all ${theme === 'dark' ? 'bg-slate-900 border-slate-800 text-amber-400 hover:bg-slate-800' : 'bg-white border-slate-200 text-violet-600 hover:bg-slate-100'} shadow-sm`}
              title="切換配色"
            >
              {theme === 'dark' ? (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364-6.364l-.707.707M6.343 17.657l-.707.707m12.728 0l-.707-.707M6.343 4.343l-.707-.707M12 7a5 5 0 100 10 5 5 0 000-10z" /></svg>
              ) : (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" /></svg>
              )}
            </button>

            {/* 帳號區塊 */}
            {user && (
              <div className={`flex items-center gap-2 pl-3 py-1 pr-1.5 rounded-full border ${theme === 'dark' ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-100 border-slate-200'}`}>
                <div className="flex flex-col text-left">
                  <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">
                    {user.isAnonymous ? '⚡ 臨時訪客' : '💼 會員用戶'}
                  </span>
                  <span className="text-xs font-mono max-w-[120px] truncate font-bold text-violet-400" title={user.uid}>
                    {user.email || user.uid}
                  </span>
                </div>
                <button 
                  onClick={handleLogout}
                  className="px-2.5 py-1 bg-red-500/10 hover:bg-red-500/25 border border-red-500/20 text-red-400 rounded-full text-xs font-bold transition-all"
                  title="登出切換帳號"
                >
                  登出
                </button>
              </div>
            )}

            {!user && (
              <button 
                onClick={() => { setShowAuthModal(true); setIsRegister(false); }}
                className="px-4 py-1.5 bg-violet-600 hover:bg-violet-700 text-white rounded-lg text-sm font-bold shadow-md shadow-violet-600/20 transition-all"
              >
                密碼登入 / 註冊
              </button>
            )}

          </div>
        </div>
      </header>

      {/* 主要內容區域 */}
      <main className="max-w-6xl mx-auto px-4 py-6 sm:py-8 grid grid-cols-1 lg:grid-cols-12 gap-6 relative">
        
        {/* 雙視窗即時同步說明提示框 */}
        <div className="col-span-12">
          <div className={`p-4 rounded-xl border flex flex-col md:flex-row items-center justify-between gap-4 transition-all shadow-md ${theme === 'dark' ? 'bg-gradient-to-r from-violet-950/30 to-indigo-950/30 border-violet-800/30' : 'bg-gradient-to-r from-violet-50 to-indigo-50 border-violet-200'}`}>
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-400">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 15l-2 5L9 9l11 4-5 2zm0 0l5 5M7.188 2.239l.777 2.897M5.136 7.965l-2.898-.777M13.95 4.05l-2.122 2.122m-5.657 5.656l-2.12 2.122" /></svg>
              </span>
              <div>
                <h4 className="font-bold text-sm sm:text-base">💡 雙向多人即時協作體驗</h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  切換下方為「🌐 公共協作看板」並在另一台設備、手機，或用無痕視窗開啟此網頁。只要任一邊異動，另一邊便會**瞬間即時變更**！
                </p>
              </div>
            </div>
            
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs text-slate-400 font-mono">APP ID: <span className="text-violet-400 font-bold">{appId}</span></span>
              <button 
                onClick={() => copyToClipboard(user?.uid || '')}
                className={`p-1.5 rounded-lg border text-xs font-bold transition-all ${theme === 'dark' ? 'bg-slate-900 border-slate-800 hover:bg-slate-800' : 'bg-white border-slate-200 hover:bg-slate-100'}`}
                title="點擊複製您的使用者唯一金鑰以在其他地方登入"
              >
                複製 UID
              </button>
            </div>
          </div>
        </div>

        {/* 左側欄：儀表板 & 新增待辦事項 (共 4 欄) */}
        <section className="col-span-12 lg:col-span-4 flex flex-col gap-6">
          
          {/* 模式切換器 (私有 vs 公共) */}
          <div className={`p-1 rounded-xl border flex transition-all shadow-inner ${theme === 'dark' ? 'bg-slate-900 border-slate-800' : 'bg-slate-100 border-slate-200'}`}>
            <button
              onClick={() => setIsPublicMode(false)}
              className={`flex-1 flex justify-center items-center gap-2 py-2.5 rounded-lg text-sm font-black tracking-wide transition-all ${
                !isPublicMode 
                  ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md' 
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
              🔒 個人私有清單
            </button>
            <button
              onClick={() => setIsPublicMode(true)}
              className={`flex-1 flex justify-center items-center gap-2 py-2.5 rounded-lg text-sm font-black tracking-wide transition-all ${
                isPublicMode 
                  ? 'bg-gradient-to-r from-indigo-600 to-fuchsia-600 text-white shadow-md' 
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" /></svg>
              🌐 公共協作看板
            </button>
          </div>

          {/* 統計儀表板 Dashboard */}
          <div className={`p-5 rounded-2xl border shadow-lg ${theme === 'dark' ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200'}`}>
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-extrabold text-base tracking-wide">📊 任務統計儀表板</h3>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${isPublicMode ? 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/20' : 'bg-violet-500/10 text-violet-400 border border-violet-500/20'}`}>
                {isPublicMode ? '公開專案' : '私有專案'}
              </span>
            </div>

            {/* 進度條 */}
            <div className="mb-5">
              <div className="flex justify-between text-xs font-bold text-slate-400 mb-1.5">
                <span>任務完成率</span>
                <span className="text-violet-400 font-mono text-sm">{completionRate}%</span>
              </div>
              <div className="h-3 w-full bg-slate-800 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-gradient-to-r from-violet-500 via-indigo-500 to-fuchsia-500 rounded-full transition-all duration-500" 
                  style={{ width: `${completionRate}%` }}
                ></div>
              </div>
            </div>

            {/* 精緻的數據格子網格 */}
            <div className="grid grid-cols-2 gap-3">
              <div className={`p-3 rounded-xl border ${theme === 'dark' ? 'bg-slate-950/40 border-slate-800/60' : 'bg-slate-50 border-slate-100'} text-center`}>
                <span className="text-[10px] text-slate-400 uppercase tracking-wider block">剩餘未完成</span>
                <span className="text-2xl font-black font-mono text-violet-400">{pendingCount}</span>
              </div>
              <div className={`p-3 rounded-xl border ${theme === 'dark' ? 'bg-slate-950/40 border-slate-800/60' : 'bg-slate-50 border-slate-100'} text-center`}>
                <span className="text-[10px] text-slate-400 uppercase tracking-wider block">高優先級任務</span>
                <span className="text-2xl font-black font-mono text-rose-400">{highPriorityCount}</span>
              </div>
            </div>

            {/* 任務種類細項小標籤 */}
            <div className="mt-4 pt-4 border-t border-slate-800/50 flex flex-wrap gap-2 text-xs">
              <span className="px-2 py-1 bg-slate-800/40 rounded-lg text-slate-400">
                💼 工作: <strong className="text-blue-400 font-mono">{workCount}</strong>
              </span>
              <span className="px-2 py-1 bg-slate-800/40 rounded-lg text-slate-400">
                🏠 生活: <strong className="text-teal-400 font-mono">{lifeCount}</strong>
              </span>
              <span className="px-2 py-1 bg-slate-800/40 rounded-lg text-slate-400">
                🎓 學習: <strong className="text-purple-400 font-mono">{studyCount}</strong>
              </span>
            </div>
          </div>

          {/* 新增任務區塊 (包含優先級與分類標籤) */}
          <div className={`p-5 rounded-2xl border shadow-lg ${theme === 'dark' ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200'}`}>
            <h3 className="font-extrabold text-base tracking-wide mb-4">✍️ 規劃新待辦項目</h3>
            
            <form onSubmit={handleAddTodo} className="flex flex-col gap-4">
              
              {/* 任務標題 */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-bold text-slate-400">你要做什麼事？</label>
                <input 
                  type="text"
                  value={newTodoText}
                  onChange={(e) => setNewTodoText(e.target.value)}
                  placeholder="寫點具體的事情，例如：完成 Firebase 章節..."
                  className={`w-full px-4 py-2.5 rounded-xl border text-sm transition-all focus:outline-none focus:ring-2 focus:ring-violet-500/50 ${
                    theme === 'dark' 
                      ? 'bg-slate-950 border-slate-800 text-white placeholder-slate-600 focus:border-violet-500' 
                      : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:border-violet-500'
                  }`}
                  required
                />
              </div>

              {/* 優先級 & 分類 */}
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-slate-400">優先程度</label>
                  <select
                    value={newTodoPriority}
                    onChange={(e) => setNewTodoPriority(e.target.value)}
                    className={`px-3 py-2 rounded-xl border text-xs focus:outline-none focus:ring-2 focus:ring-violet-500/50 transition-all ${
                      theme === 'dark' ? 'bg-slate-950 border-slate-800 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-900'
                    }`}
                  >
                    <option value="high">🔴 高級（重要緊急）</option>
                    <option value="medium">🟡 中級（一般重要）</option>
                    <option value="low">🟢 低級（瑣碎事項）</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-slate-400">分類標籤</label>
                  <select
                    value={newTodoCategory}
                    onChange={(e) => setNewTodoCategory(e.target.value)}
                    className={`px-3 py-2 rounded-xl border text-xs focus:outline-none focus:ring-2 focus:ring-violet-500/50 transition-all ${
                      theme === 'dark' ? 'bg-slate-950 border-slate-800 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-900'
                    }`}
                  >
                    <option value="工作">💼 工作任務</option>
                    <option value="生活">🏠 生活大小事</option>
                    <option value="學習">🎓 學習提升</option>
                    <option value="其他">📌 其他瑣屑</option>
                  </select>
                </div>
              </div>

              {/* 到期日 */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-bold text-slate-400">截止時間 (可選)</label>
                <input 
                  type="date"
                  value={newTodoDueDate}
                  onChange={(e) => setNewTodoDueDate(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:ring-2 focus:ring-violet-500/50 transition-all ${
                    theme === 'dark' ? 'bg-slate-950 border-slate-800 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                />
              </div>

              {/* 新增按鈕 */}
              <button 
                type="submit"
                disabled={!newTodoText.trim()}
                className={`w-full py-3 rounded-xl font-bold text-sm tracking-wider flex justify-center items-center gap-2 shadow-lg transition-all ${
                  newTodoText.trim() 
                    ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-violet-600/20 hover:scale-[1.02] hover:brightness-110 cursor-pointer' 
                    : 'bg-slate-800 text-slate-500 border border-slate-700/50 cursor-not-allowed'
                }`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" /></svg>
                新增一筆待辦事項
              </button>

            </form>
          </div>

        </section>

        {/* 右側欄：待辦清單、進階篩選與列表 (共 8 欄) */}
        <section className="col-span-12 lg:col-span-8 flex flex-col gap-4">
          
          {/* 精緻篩選控制面板 Glass Panel */}
          <div className={`p-4 rounded-2xl border shadow-md flex flex-col md:flex-row items-center justify-between gap-4 transition-all ${theme === 'dark' ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200'}`}>
            
            {/* 搜尋框 */}
            <div className="relative w-full md:max-w-xs">
              <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-slate-500">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
              </span>
              <input 
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜尋待辦事項關鍵字..."
                className={`w-full pl-10 pr-4 py-2 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-violet-500/50 transition-all ${
                  theme === 'dark' ? 'bg-slate-950 border-slate-800 text-white placeholder-slate-600' : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>

            {/* 分類與重要程度交織過濾選單 */}
            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end">
              
              {/* 優先度 */}
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className={`px-3 py-2 rounded-xl border text-xs focus:outline-none ${
                  theme === 'dark' ? 'bg-slate-950 border-slate-800 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-900'
                }`}
              >
                <option value="all">所有優先級</option>
                <option value="high">🔴 僅看高優先級</option>
                <option value="medium">🟡 僅看中優先級</option>
                <option value="low">🟢 僅看低優先級</option>
              </select>

              {/* 分類標籤 */}
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className={`px-3 py-2 rounded-xl border text-xs focus:outline-none ${
                  theme === 'dark' ? 'bg-slate-950 border-slate-800 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-900'
                }`}
              >
                <option value="all">所有分類</option>
                <option value="工作">💼 工作項目</option>
                <option value="生活">🏠 生活項目</option>
                <option value="學習">🎓 學習提升</option>
                <option value="其他">📌 其他事項</option>
              </select>

            </div>

          </div>

          {/* 狀態切換標籤 (全部, 進行中, 已完成) */}
          <div className="flex justify-between items-center px-1">
            <div className="flex gap-1">
              {[
                { id: 'all', label: '全部待辦', count: todos.length },
                { id: 'active', label: '進行中', count: pendingCount },
                { id: 'completed', label: '已完成', count: completedCount }
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 ${
                    statusFilter === tab.id 
                      ? 'bg-violet-600 text-white shadow-md' 
                      : `${theme === 'dark' ? 'text-slate-400 hover:bg-slate-900 hover:text-slate-200' : 'text-slate-600 hover:bg-slate-200 hover:text-slate-950'}`
                  }`}
                >
                  {tab.label}
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${statusFilter === tab.id ? 'bg-violet-700/50 text-white' : 'bg-slate-800 text-slate-400'}`}>
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>

            {/* 一鍵清理 */}
            {completedCount > 0 && (
              <button 
                onClick={handleClearCompleted}
                className="text-xs text-rose-400 hover:text-rose-300 font-bold flex items-center gap-1 py-1 px-2.5 rounded-lg hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition-all"
                title="清空所有完成的事項"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                清除已完成
              </button>
            )}
          </div>

          {/* 待辦事項清單核心區塊 */}
          <div className="flex flex-col gap-3">
            
            {loadingData ? (
              <div className="py-20 text-center flex flex-col items-center">
                <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-violet-500 mb-2"></div>
                <p className="text-sm text-slate-400 font-medium">資料高速同步中，請稍候...</p>
              </div>
            ) : filteredAndSortedTodos.length === 0 ? (
              
              /* 空白任務狀態插圖 */
              <div className={`py-16 px-6 rounded-2xl border border-dashed text-center flex flex-col items-center justify-center ${theme === 'dark' ? 'bg-slate-900/20 border-slate-800' : 'bg-slate-100/40 border-slate-200'}`}>
                <div className="text-slate-600 mb-3 animate-bounce">
                  <svg className="w-12 h-12 stroke-violet-500/40" fill="none" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                </div>
                <h4 className="font-bold text-slate-300">目前沒有找到符合條件的待辦事項</h4>
                <p className="text-xs text-slate-500 mt-1 max-w-sm">
                  您的列表無比乾淨！現在就在左側「規劃新待辦項目」輸入任務，或者切換過濾篩選條件吧。
                </p>
              </div>

            ) : (
              
              /* 待辦清單清單 */
              <div className="space-y-3">
                {filteredAndSortedTodos.map((todo) => {
                  const isOverdue = todo.dueDate && new Date(todo.dueDate) < new Date() && !todo.completed;
                  return (
                    <div 
                      key={todo.id}
                      className={`p-4 rounded-xl border flex items-center justify-between gap-4 transition-all duration-300 ${
                        todo.completed 
                          ? `${theme === 'dark' ? 'bg-slate-950/40 border-slate-900/60 opacity-60' : 'bg-slate-100/50 border-slate-200 opacity-60'}` 
                          : `${theme === 'dark' ? 'bg-slate-900/70 border-slate-800 hover:border-slate-700/80 shadow-md' : 'bg-white border-slate-200 hover:shadow-md'}`
                      }`}
                    >
                      
                      {/* 左側：勾選盒、任務文字 */}
                      <div className="flex items-center gap-3.5 flex-1 min-w-0">
                        
                        {/* 自訂酷炫勾選按鈕 */}
                        <button 
                          onClick={() => handleToggleComplete(todo)}
                          className={`w-6 h-6 shrink-0 rounded-full border-2 flex items-center justify-center transition-all ${
                            todo.completed 
                              ? 'bg-violet-600 border-violet-600 text-white shadow-md shadow-violet-600/20' 
                              : `border-slate-500 hover:border-violet-400`
                          }`}
                        >
                          {todo.completed && (
                            <svg className="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7" /></svg>
                          )}
                        </button>

                        {/* 內容/編輯狀態 */}
                        <div className="flex-1 min-w-0">
                          {editingTodoId === todo.id ? (
                            <div className="flex items-center gap-1.5">
                              <input 
                                type="text"
                                value={editingText}
                                onChange={(e) => setEditingText(e.target.value)}
                                className={`w-full px-3 py-1 text-sm rounded-lg border focus:outline-none focus:ring-1 focus:ring-violet-500 ${
                                  theme === 'dark' ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                                }`}
                                autoFocus
                              />
                              <button 
                                onClick={() => handleSaveEdit(todo.id)}
                                className="p-1 text-emerald-400 hover:text-emerald-300 font-bold"
                              >
                                儲存
                              </button>
                              <button 
                                onClick={() => setEditingTodoId(null)}
                                className="p-1 text-slate-400 hover:text-slate-300"
                              >
                                取消
                              </button>
                            </div>
                          ) : (
                            <div className="flex flex-col gap-1">
                              <p className={`text-sm font-bold truncate leading-tight transition-all ${todo.completed ? 'line-through text-slate-500' : ''}`}>
                                {todo.text}
                              </p>
                              
                              {/* 備註與成員標籤資訊 */}
                              <div className="flex flex-wrap items-center gap-2">
                                
                                {/* 重要度 Badge */}
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${getPriorityBadgeColor(todo.priority)}`}>
                                  {todo.priority === 'high' ? '高' : todo.priority === 'medium' ? '中' : '低'}優先
                                </span>

                                {/* 分類 Badge */}
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${getCategoryColor(todo.category)}`}>
                                  {todo.category}
                                </span>

                                {/* 時間 Badge */}
                                {todo.dueDate && (
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1 ${
                                    isOverdue 
                                      ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20 animate-pulse' 
                                      : 'bg-slate-800/60 text-slate-400'
                                  }`}>
                                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                                    {todo.dueDate} {isOverdue ? '(已過期)' : '到期'}
                                  </span>
                                )}

                                {/* 公共模式下顯示發言者 */}
                                {isPublicMode && todo.creatorName && (
                                  <span className="text-[10px] text-slate-500 font-mono bg-slate-800/20 px-1.5 py-0.5 rounded">
                                    ✍️ {todo.creatorName}
                                  </span>
                                )}

                              </div>
                            </div>
                          )}
                        </div>

                      </div>

                      {/* 右側：編輯與刪除控制區 */}
                      <div className="flex items-center gap-1 shrink-0">
                        
                        {/* 編輯 */}
                        {editingTodoId !== todo.id && !todo.completed && (
                          <button 
                            onClick={() => startEditing(todo)}
                            className={`p-1.5 rounded-lg border transition-all ${
                              theme === 'dark' ? 'bg-slate-800/40 border-slate-800 hover:bg-slate-800 text-slate-400 hover:text-white' : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-500'
                            }`}
                            title="編輯此代辦"
                          >
                            <svg className="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                          </button>
                        )}

                        {/* 刪除 */}
                        <button 
                          onClick={() => handleDeleteTodo(todo.id)}
                          className="p-1.5 rounded-lg border border-transparent hover:border-rose-500/20 hover:bg-rose-500/10 text-slate-500 hover:text-rose-400 transition-all"
                          title="刪除任務"
                        >
                          <svg className="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                        </button>

                      </div>

                    </div>
                  );
                })}
              </div>

            )}

          </div>

        </section>

      </main>

      {/* 底部 Footer */}
      <footer className={`mt-20 py-8 border-t text-center text-xs transition-colors duration-300 ${theme === 'dark' ? 'border-slate-900 bg-slate-950/60 text-slate-500' : 'border-slate-200 bg-slate-100 text-slate-500'}`}>
        <p className="font-bold tracking-wider">SyncTodo Realtime Task Manager</p>
        <p className="mt-1">基於安全防護機制，每次造訪若無登入，系統將會為您建立即開即用的私密雲端資料路徑。</p>
        <p className="mt-2 font-mono text-[10px] text-violet-500/75">© 2026 SyncTodo. Powered by Cloud Firestore Dynamic Channel.</p>
      </footer>

      {/* 獨立模組：會員登入登出彈窗 (以取代 Alert 與 Confirm 阻斷) */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className={`w-full max-w-md p-6 rounded-2xl border shadow-2xl transition-all ${theme === 'dark' ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'}`}>
            
            <div className="flex justify-between items-center mb-5">
              <h4 className="text-lg font-black">{isRegister ? '🔑 註冊新雲端帳號' : '🔐 登入您的雲端儲存空間'}</h4>
              <button 
                onClick={() => { setShowAuthModal(false); setAuthError(''); }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-all"
              >
                ✕
              </button>
            </div>

            {authError && (
              <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 text-red-400 rounded-xl text-xs font-bold font-mono">
                ⚠ {authError}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="flex flex-col gap-4">
              
              <div className="flex flex-col gap-1">
                <label className="text-xs font-bold text-slate-400">電子郵件 (Email)</label>
                <input 
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className={`w-full px-4 py-2.5 rounded-xl border text-sm transition-all focus:outline-none focus:ring-1 focus:ring-violet-500 ${
                    theme === 'dark' ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                  required
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-bold text-slate-400">密碼 (Password)</label>
                <input 
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="輸入 6 位以上安全密碼"
                  className={`w-full px-4 py-2.5 rounded-xl border text-sm transition-all focus:outline-none focus:ring-1 focus:ring-violet-500 ${
                    theme === 'dark' ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                  required
                />
              </div>

              <button 
                type="submit"
                className="w-full py-3 bg-gradient-to-r from-violet-600 to-indigo-600 hover:brightness-110 text-white rounded-xl font-bold text-sm shadow-lg shadow-violet-600/20 transition-all"
              >
                {isRegister ? '完成註冊並登入' : '登入空間'}
              </button>

            </form>

            <div className="mt-4 pt-4 border-t border-slate-800/50 text-center text-xs">
              {isRegister ? (
                <p className="text-slate-400">
                  已經有帳號？{' '}
                  <button onClick={() => setIsRegister(false)} className="text-violet-400 hover:underline font-bold">
                    立即登入
                  </button>
                </p>
              ) : (
                <p className="text-slate-400">
                  還沒有雲端帳號？{' '}
                  <button onClick={() => setIsRegister(true)} className="text-violet-400 hover:underline font-bold">
                    註冊專屬空間
                  </button>
                </p>
              )}
            </div>

          </div>
        </div>
      )}

      {/* 整合式 Toast 通知浮空泡泡 */}
      {toast.show && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-2xl border animate-slide-in text-xs font-bold bg-slate-900 border-violet-800/40 text-violet-300">
          <span className="flex h-2 w-2 relative">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-violet-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-violet-500"></span>
          </span>
          {toast.message}
        </div>
      )}

    </div>
  );
}