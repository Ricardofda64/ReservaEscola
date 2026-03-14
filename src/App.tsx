import React, { useState, useEffect, useCallback } from 'react';
import { 
  Calendar, 
  Clock, 
  Plus, 
  Users, 
  Package, 
  Trash2, 
  CheckCircle2, 
  AlertCircle,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  UserPlus,
  MessageSquare,
  X,
  LogIn
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  collection, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  query, 
  where, 
  getDocs,
  setDoc,
  getDoc,
  Timestamp
} from 'firebase/firestore';
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  onAuthStateChanged, 
  signOut,
  signInWithPopup,
  GoogleAuthProvider
} from 'firebase/auth';
import { db, auth, handleFirestoreError, OperationType } from './firebase';

type User = {
  id: string;
  name: string;
  social_name?: string;
  email: string;
  role: string; // Perfil: Administrador ou Usuário Padrão
  function?: string; // Função: Professor, Coordenador, etc.
  phone: string;
  password?: string;
  is_admin: boolean;
  photo?: string;
};

type Item = {
  id: string;
  name: string;
  type: string;
  description: string;
  photo?: string;
  current_status?: string;
};

type Reservation = {
  id: string;
  user_id: string;
  start_time: string;
  end_time: string;
  user_name: string;
  status: string;
  item_ids: string[];
  items?: Item[];
};

type View = 'dashboard' | 'items' | 'users' | 'reservations';

export default function App() {
  const [view, setView] = useState<View>('dashboard');
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isLoginView, setIsLoginView] = useState(true);
  const [users, setUsers] = useState<User[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [conflicts, setConflicts] = useState<any[]>([]);
  const [editConflicts, setEditConflicts] = useState<any[]>([]);

  // Form states
  const [newItem, setNewItem] = useState({ name: '', type: 'equipment', description: '', photo: '' });
  const [newUser, setNewUser] = useState({ name: '', social_name: '', email: '', role: 'Usuário Padrão', function: '', phone: '', password: '', photo: '' });
  const [loginData, setLoginData] = useState({ phone: '', password: '' });
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [extendingRes, setExtendingRes] = useState<Reservation | null>(null);
  const [extensionTime, setExtensionTime] = useState('');
  const [newReservation, setNewReservation] = useState({ 
    item_ids: [] as string[], 
    user_id: '', 
    start_date: '', 
    start_time: '', 
    end_date: '', 
    end_time: '' 
  });
  const [editingReservation, setEditingReservation] = useState<Reservation | null>(null);
  const [editResData, setEditResData] = useState({ 
    start_date: '', 
    start_time: '', 
    end_date: '', 
    end_time: '',
    item_ids: [] as string[]
  });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        try {
          const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
          if (userDoc.exists()) {
            const userData = { id: firebaseUser.uid, ...userDoc.data() } as User;
            setCurrentUser(userData);
            setNewReservation(prev => ({ ...prev, user_id: firebaseUser.uid }));
          } else {
            // Se o documento não existe mas o usuário está no Auth (ex: após reset)
            // Vamos permitir que ele entre mas com dados básicos ou forçar recriação
            console.log("Usuário autenticado mas sem perfil no Firestore.");
            setCurrentUser(null); 
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, `users/${firebaseUser.uid}`);
        }
      } else {
        setCurrentUser(null);
      }
      setIsAuthReady(true);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!isAuthReady) return;

    const unsubUsers = onSnapshot(collection(db, 'users'), (snapshot) => {
      const usersList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as User));
      setUsers(usersList);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'users'));

    const unsubItems = onSnapshot(collection(db, 'items'), (snapshot) => {
      const itemsList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Item));
      setItems(itemsList);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'items'));

    const unsubReservations = onSnapshot(collection(db, 'reservations'), (snapshot) => {
      const resList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Reservation));
      setReservations(resList);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'reservations'));

    return () => {
      unsubUsers();
      unsubItems();
      unsubReservations();
    };
  }, [isAuthReady]);

  const showMessage = (text: string, type: 'success' | 'error') => {
    setMessage({ text, type });
    setTimeout(() => setMessage(null), 3000);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      // Usa o celular como identificador interno para o Firebase
      const phoneClean = loginData.phone.replace(/\D/g, '');
      const phoneEmail = `${phoneClean}@reserva.escola`;
      const userCredential = await signInWithEmailAndPassword(auth, phoneEmail, loginData.password);
      const firebaseUser = userCredential.user;

      // Verificar se o documento existe. Se não existir (após reset), vamos criar um básico
      const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
      if (!userDoc.exists()) {
        const isFirst = users.length === 0;
        const newUserProfile = {
          name: `Usuário ${phoneClean}`,
          social_name: '',
          email: '',
          role: isFirst ? 'Administrador' : 'Usuário Padrão',
          function: 'Recuperado após reset',
          phone: loginData.phone,
          is_admin: isFirst,
          photo: ''
        };
        await setDoc(doc(db, 'users', firebaseUser.uid), newUserProfile);
        setCurrentUser({ id: firebaseUser.uid, ...newUserProfile } as User);
        showMessage('Perfil recuperado após reinicialização!', 'success');
      } else {
        showMessage('Bem-vindo!', 'success');
      }
    } catch (error: any) {
      let msg = 'Celular ou senha incorretos';
      if (error.code === 'auth/user-not-found') {
        const phoneClean = loginData.phone.replace(/\D/g, '');
        const existsInDb = users.some(u => u.phone.replace(/\D/g, '') === phoneClean);
        if (existsInDb) {
          msg = 'Seu perfil já existe! Clique em "Criar Conta" para definir sua senha.';
        } else {
          msg = 'Usuário não encontrado. Clique em "Criar Conta".';
        }
      }
      showMessage(msg, 'error');
    }
  };

  const handleGoogleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      const result = await signInWithPopup(auth, provider);
      const firebaseUser = result.user;
      
      const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
      if (!userDoc.exists()) {
        const newUserProfile = {
          name: firebaseUser.displayName || 'Usuário',
          email: firebaseUser.email || '',
          phone: '',
          role: 'Usuário Padrão',
          is_admin: false,
          photo: firebaseUser.photoURL || ''
        };
        await setDoc(doc(db, 'users', firebaseUser.uid), newUserProfile);
      }
      showMessage('Login com Google realizado!', 'success');
    } catch (error: any) {
      showMessage(error.message || 'Erro no login com Google', 'error');
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const phoneEmail = `${newUser.phone.replace(/\D/g, '')}@reserva.escola`;
      
      // Se o admin estiver logado, ele está criando um usuário para outro
      if (currentUser?.is_admin) {
        console.log('Admin criando usuário:', newUser.name);
        const userProfile = {
          name: newUser.name,
          social_name: newUser.social_name,
          email: newUser.email,
          role: newUser.role || 'Usuário Padrão',
          function: newUser.function,
          phone: newUser.phone,
          is_admin: newUser.role === 'Administrador',
          photo: newUser.photo,
          created_at: new Date().toISOString()
        };
        try {
          const docRef = await addDoc(collection(db, 'users'), userProfile);
          console.log('Documento do usuário criado com sucesso no Firestore, ID:', docRef.id);
          showMessage('Perfil de usuário criado! Ele deve se cadastrar para acessar.', 'success');
          setNewUser({ name: '', social_name: '', email: '', role: 'Usuário Padrão', function: '', phone: '', password: '', photo: '' });
        } catch (fsError: any) {
          console.error('Erro ao salvar usuário no Firestore:', fsError);
          showMessage(`Erro ao salvar no banco: ${fsError.message}`, 'error');
        }
        return;
      }

      // Cadastro normal (público)
      const userCredential = await createUserWithEmailAndPassword(auth, phoneEmail, newUser.password);
      const firebaseUser = userCredential.user;
      
      // Verificar se o Admin já criou um perfil para este celular
      const phoneClean = newUser.phone.replace(/\D/g, '');
      const existingProfile = users.find(u => u.phone.replace(/\D/g, '') === phoneClean);
      
      const userProfile = {
        name: existingProfile?.name || newUser.name,
        social_name: existingProfile?.social_name || newUser.social_name,
        email: existingProfile?.email || newUser.email,
        role: existingProfile?.role || (users.length === 0 ? 'Administrador' : 'Usuário Padrão'),
        function: existingProfile?.function || newUser.function,
        phone: newUser.phone,
        is_admin: existingProfile?.is_admin || (users.length === 0 || existingProfile?.role === 'Administrador'),
        photo: existingProfile?.photo || newUser.photo
      };

      await setDoc(doc(db, 'users', firebaseUser.uid), userProfile);
      
      // Se existia um perfil temporário (criado pelo admin com ID aleatório), removemos
      if (existingProfile && existingProfile.id !== firebaseUser.uid) {
        try {
          await deleteDoc(doc(db, 'users', existingProfile.id));
        } catch (e) {
          console.error("Erro ao remover perfil temporário:", e);
        }
      }

      showMessage('Conta criada com sucesso!', 'success');
      setIsLoginView(true);
    } catch (error: any) {
      let errorMsg = error.message || 'Erro ao realizar cadastro';
      if (error.code === 'auth/operation-not-allowed') {
        errorMsg = 'O provedor de E-mail/Senha está desativado no Console do Firebase.';
      } else if (error.code === 'auth/email-already-in-use') {
        errorMsg = 'Este número já possui uma conta. Tente fazer login. Se você reiniciou o sistema, use sua senha anterior para entrar e recuperar o perfil.';
      }
      showMessage(errorMsg, 'error');
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setCurrentUser(null);
    setView('dashboard');
  };

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await addDoc(collection(db, 'items'), newItem);
      setNewItem({ name: '', type: 'equipment', description: '', photo: '' });
      showMessage('Item cadastrado com sucesso!', 'success');
    } catch (error: any) {
      const msg = error.message?.includes('permission-denied') ? 'Sem permissão de administrador' : 'Erro ao cadastrar item';
      showMessage(msg, 'error');
      console.error(error);
    }
  };

  const handleUpdateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    try {
      const { id, ...data } = editingItem;
      await updateDoc(doc(db, 'items', id), data);
      setEditingItem(null);
      showMessage('Item atualizado com sucesso!', 'success');
    } catch (error: any) {
      const msg = error.message?.includes('permission-denied') ? 'Sem permissão de administrador' : 'Erro ao atualizar item';
      showMessage(msg, 'error');
    }
  };

  const handleDeleteItem = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'items', id));
      showMessage('Item excluído com sucesso!', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `items/${id}`);
    }
  };

  const handleCreateReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReservation.user_id) return;
    if (newReservation.item_ids.length === 0) {
      showMessage('Selecione ao menos um item.', 'error');
      return;
    }
    
    const start = `${newReservation.start_date}T${newReservation.start_time}`;
    const end = `${newReservation.end_date}T${newReservation.end_time}`;

    if (new Date(start) >= new Date(end)) {
      showMessage('Horário de início deve ser anterior ao término', 'error');
      return;
    }

    try {
      await addDoc(collection(db, 'reservations'), {
        user_id: newReservation.user_id,
        user_name: currentUser?.name || 'Usuário',
        start_time: start,
        end_time: end,
        item_ids: newReservation.item_ids,
        status: 'Planejado'
      });
      setNewReservation({ item_ids: [], user_id: currentUser?.id || '', start_date: '', start_time: '', end_date: '', end_time: '' });
      showMessage('Reserva realizada!', 'success');
      setView('dashboard');
    } catch (error: any) {
      const msg = error.message?.includes('permission-denied') ? 'Erro de permissão na reserva' : 'Erro ao realizar reserva';
      showMessage(msg, 'error');
    }
  };

  const handleDeleteReservation = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'reservations', id));
      showMessage('Reserva cancelada!', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `reservations/${id}`);
    }
  };

  const handleCloseReservation = async (id: string) => {
    try {
      await updateDoc(doc(db, 'reservations', id), { status: 'Encerrado' });
      showMessage('Reserva encerrada!', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `reservations/${id}`);
    }
  };

  const maskPhone = (value: string) => {
    return value
      .replace(/\D/g, '')
      .replace(/(\d{2})(\d)/, '($1)$2')
      .replace(/(\d{5})(\d)/, '$1-$2')
      .replace(/(-\d{4})\d+?$/, '$1');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>, callback: (base64: string) => void) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showMessage('Apenas arquivos de imagem são permitidos', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      const img = new Image();
      img.onload = () => {
        // Redimensionar para no máximo 400px de largura/altura mantendo proporção
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        const MAX_SIZE = 400;

        if (width > height) {
          if (width > MAX_SIZE) {
            height *= MAX_SIZE / width;
            width = MAX_SIZE;
          }
        } else {
          if (height > MAX_SIZE) {
            width *= MAX_SIZE / height;
            height = MAX_SIZE;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);

        // Comprimir para JPEG com qualidade 0.7 (70%)
        const compressedBase64 = canvas.toDataURL('image/jpeg', 0.7);
        callback(compressedBase64);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    try {
      const { id, ...data } = editingUser;
      await updateDoc(doc(db, 'users', id), data);
      setEditingUser(null);
      showMessage('Usuário atualizado!', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${editingUser.id}`);
    }
  };

  const handleUpdateReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReservation) return;

    const start = `${editResData.start_date}T${editResData.start_time}`;
    const end = `${editResData.end_date}T${editResData.end_time}`;

    try {
      await updateDoc(doc(db, 'reservations', editingReservation.id), {
        start_time: start,
        end_time: end,
        item_ids: editResData.item_ids
      });
      setEditingReservation(null);
      showMessage('Reserva atualizada!', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `reservations/${editingReservation.id}`);
    }
  };

  const handleExtendReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extendingRes) return;
    try {
      await updateDoc(doc(db, 'reservations', extendingRes.id), { end_time: extensionTime });
      setExtendingRes(null);
      showMessage('Reserva ampliada!', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `reservations/${extendingRes.id}`);
    }
  };

  const handleDeleteUser = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'users', id));
      showMessage('Usuário excluído!', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${id}`);
    }
  };

  const handleRemoveItemFromReservation = async (reservationId: string, itemId: string) => {
    const res = reservations.find(r => r.id === reservationId);
    if (!res) return;
    const newItemIds = res.item_ids.filter(id => id !== itemId);
    if (newItemIds.length === 0) {
      handleDeleteReservation(reservationId);
      return;
    }
    try {
      await updateDoc(doc(db, 'reservations', reservationId), { item_ids: newItemIds });
      showMessage('Item removido!', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `reservations/${reservationId}`);
    }
  };

  const formatDate = (iso: string) => {
    const date = new Date(iso);
    return date.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const handleResetDatabase = async () => {
    try {
      setLoading(true);
      setShowResetConfirm(false);
      console.log('Iniciando reinicialização do sistema...');
      
      // Delete reservations
      const resSnap = await getDocs(collection(db, 'reservations'));
      console.log(`Deletando ${resSnap.size} reservas...`);
      for (const d of resSnap.docs) {
        try {
          await deleteDoc(doc(db, 'reservations', d.id));
        } catch (e) {
          console.error(`Erro ao deletar reserva ${d.id}:`, e);
        }
      }
      
      // Delete items
      const itemsSnap = await getDocs(collection(db, 'items'));
      console.log(`Deletando ${itemsSnap.size} itens...`);
      for (const d of itemsSnap.docs) {
        try {
          await deleteDoc(doc(db, 'items', d.id));
        } catch (e) {
          console.error(`Erro ao deletar item ${d.id}:`, e);
        }
      }
      
      // Delete users (except current)
      const usersSnap = await getDocs(collection(db, 'users'));
      console.log(`Deletando ${usersSnap.size - 1} usuários...`);
      for (const d of usersSnap.docs) {
        if (d.id !== currentUser?.id) {
          try {
            await deleteDoc(doc(db, 'users', d.id));
          } catch (e) {
            console.error(`Erro ao deletar usuário ${d.id}:`, e);
          }
        }
      }
      
      showMessage('Sistema reiniciado com sucesso!', 'success');
      setTimeout(() => window.location.reload(), 1000);
    } catch (error: any) {
      console.error('Erro fatal ao reiniciar sistema:', error);
      showMessage(`Erro ao reiniciar: ${error.message || 'Erro desconhecido'}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  const NavItem = ({ id, icon: Icon, label }: { id: View, icon: any, label: string }) => (
    <button
      id={`nav-${id}`}
      onClick={() => setView(id)}
      className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 ${
        view === id 
          ? 'bg-zinc-900 text-white shadow-lg shadow-zinc-200' 
          : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900'
      }`}
    >
      <Icon size={20} />
      <span className="font-medium">{label}</span>
    </button>
  );

  if (!currentUser) {
    return (
      <div id="login-screen" className="min-h-screen bg-zinc-50 flex items-center justify-center p-4">
        <motion.div 
          id="login-card"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white p-8 rounded-3xl shadow-xl border border-zinc-200 w-full max-w-md"
        >
          <div className="flex flex-col items-center gap-4 mb-8">
            <div className="w-12 h-12 bg-zinc-900 rounded-2xl flex items-center justify-center text-white">
              <Calendar size={24} />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900">ReservaEscola</h1>
            <p className="text-zinc-500 text-center">
              {isLoginView ? 'Entre com seu celular e senha' : 'Crie sua conta para começar'}
            </p>
          </div>

          {isLoginView ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-zinc-700 mb-1">Celular</label>
                <input 
                  type="text" 
                  required
                  placeholder="(99)99999-9999"
                  value={loginData.phone}
                  onChange={e => setLoginData({...loginData, phone: maskPhone(e.target.value)})}
                  className="w-full px-4 py-3 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-700 mb-1">Senha</label>
                <input 
                  type="password" 
                  required
                  placeholder="••••••••"
                  value={loginData.password}
                  onChange={e => setLoginData({...loginData, password: e.target.value})}
                  className="w-full px-4 py-3 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                />
              </div>
              <button 
                id="login-submit-btn"
                type="submit"
                className="w-full bg-zinc-900 text-white py-3 rounded-xl font-bold hover:bg-zinc-800 transition-all shadow-lg"
              >
                Entrar
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-4">
              <div className="flex flex-col items-center gap-4 mb-6">
                <div className="w-24 h-32 bg-zinc-100 rounded-xl border-2 border-dashed border-zinc-200 flex flex-col items-center justify-center overflow-hidden relative group">
                  {newUser.photo ? (
                    <img src={newUser.photo} alt="Preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    <>
                      <Plus size={24} className="text-zinc-400" />
                      <span className="text-[10px] text-zinc-400 font-bold uppercase">Foto 3x4</span>
                    </>
                  )}
                  <input 
                    type="file" 
                    accept=".jpg,.jpeg"
                    onChange={e => handleFileChange(e, (base64) => setNewUser({...newUser, photo: base64}))}
                    className="absolute inset-0 opacity-0 cursor-pointer"
                  />
                </div>
                <p className="text-[10px] text-zinc-400">JPG, Máx 10MB</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-zinc-700 mb-1">Nome Completo</label>
                <input 
                  type="text" 
                  required
                  value={newUser.name}
                  onChange={e => setNewUser({...newUser, name: e.target.value})}
                  className="w-full px-4 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-700 mb-1">Nome Social (Opcional)</label>
                <input 
                  type="text" 
                  value={newUser.social_name}
                  onChange={e => setNewUser({...newUser, social_name: e.target.value})}
                  className="w-full px-4 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-700 mb-1">E-mail</label>
                <input 
                  type="email" 
                  required
                  value={newUser.email}
                  onChange={e => setNewUser({...newUser, email: e.target.value})}
                  className="w-full px-4 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">Celular</label>
                  <input 
                    type="text" 
                    required
                    value={newUser.phone}
                    onChange={e => setNewUser({...newUser, phone: maskPhone(e.target.value)})}
                    className="w-full px-4 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">Perfil</label>
                  <select 
                    value={newUser.role}
                    onChange={e => setNewUser({...newUser, role: e.target.value})}
                    className="w-full px-4 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                  >
                    <option value="Usuário Padrão">Usuário Padrão</option>
                    <option value="Administrador">Administrador</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-zinc-700 mb-1">Função</label>
                  <input 
                    type="text" 
                    required
                    placeholder="Ex: Professor, Coordenador..."
                    value={newUser.function}
                    onChange={e => setNewUser({...newUser, function: e.target.value})}
                    className="w-full px-4 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-700 mb-1">Senha</label>
                <input 
                  type="password" 
                  required
                  value={newUser.password}
                  onChange={e => setNewUser({...newUser, password: e.target.value})}
                  className="w-full px-4 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 outline-none transition-all"
                />
              </div>
              <button 
                type="submit"
                className="w-full bg-zinc-900 text-white py-3 rounded-xl font-bold hover:bg-zinc-800 transition-all shadow-lg"
              >
                Criar Conta
              </button>
            </form>
          )}

          <div className="mt-6 text-center">
            <button 
              onClick={() => setIsLoginView(!isLoginView)}
              className="text-sm text-zinc-500 hover:text-zinc-900 font-medium"
            >
              {isLoginView ? 'Não tem uma conta? Cadastre-se' : 'Já tem uma conta? Entre aqui'}
            </button>
          </div>
        </motion.div>
        
        {/* Notifications */}
        <AnimatePresence>
          {message && (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className={`fixed top-6 right-6 p-4 rounded-xl shadow-xl flex items-center gap-3 z-50 ${
                message.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-rose-50 text-rose-700 border border-rose-100'
              }`}
            >
              {message.type === 'success' ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
              <span className="font-medium">{message.text}</span>
              <button 
                onClick={() => setMessage(null)}
                className="hidden md:block p-1 hover:bg-black/5 rounded-lg transition-colors ml-2"
              >
                <X size={16} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
        {/* Copyright */}
        <div className="fixed bottom-4 right-4 text-[10px] text-zinc-400 font-medium z-50 pointer-events-none">
          © 2026 ReservaEscola | by Ricardo Albuquerque
        </div>
      </div>
    );
  }

  return (
    <div id="app-container" className="min-h-screen flex bg-zinc-50">
      {/* Sidebar */}
      <aside id="sidebar" className="w-64 bg-white border-r border-zinc-200 p-6 flex flex-col gap-8">
        <div className="flex items-center gap-2 px-2">
          <div className="w-8 h-8 bg-zinc-900 rounded-lg flex items-center justify-center text-white">
            <Calendar size={18} />
          </div>
          <h1 className="text-xl font-bold tracking-tight">ReservaEscola</h1>
        </div>

        <nav id="sidebar-nav" className="flex flex-col gap-2">
          <NavItem id="dashboard" icon={LayoutDashboard} label="Dashboard" />
          <NavItem id="reservations" icon={Calendar} label="Reservas" />
          <NavItem id="items" icon={Package} label="Itens" />
          {currentUser.is_admin && <NavItem id="users" icon={Users} label="Usuários" />}
        </nav>

        <div className="mt-auto pt-6 border-t border-zinc-100">
          <div className="mb-4 px-4">
            <div className="text-xs font-bold text-zinc-400 uppercase mb-1">Logado como</div>
            <div className="text-sm font-bold text-zinc-900 truncate">{currentUser.name}</div>
            <div className="text-[10px] text-zinc-500">{currentUser.is_admin ? 'Administrador' : currentUser.role}</div>
          </div>
          <button 
            onClick={handleLogout}
            className="flex items-center gap-3 px-4 py-3 text-zinc-400 hover:text-zinc-900 transition-colors w-full"
          >
            <LogOut size={20} />
            <span className="font-medium">Sair</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-8 overflow-y-auto max-w-6xl mx-auto w-full">
        {/* Header */}
        <header className="flex justify-between items-center mb-8">
          <div>
            <h2 className="text-3xl font-bold text-zinc-900">
              {view === 'dashboard' && 'Visão Geral'}
              {view === 'reservations' && 'Gerenciar Reservas'}
              {view === 'items' && 'Equipamentos e Espaços'}
              {view === 'users' && 'Usuários e Equipe'}
            </h2>
            <p className="text-zinc-500 mt-1">
              {view === 'dashboard' && 'Acompanhe as reservas atuais e próximas.'}
              {view === 'reservations' && 'Crie e gerencie agendamentos.'}
              {view === 'items' && 'Cadastre novos recursos para a escola.'}
              {view === 'users' && 'Gerencie quem pode utilizar o sistema.'}
            </p>
          </div>

          <div className="flex gap-3">
            {view === 'dashboard' && (
              <button 
                onClick={() => setView('reservations')}
                className="bg-zinc-900 text-white px-5 py-2.5 rounded-xl font-medium flex items-center gap-2 hover:bg-zinc-800 transition-all shadow-sm"
              >
                <Plus size={18} />
                Nova Reserva
              </button>
            )}
          </div>
        </header>

        {/* Notifications */}
        <AnimatePresence>
          {message && (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className={`fixed top-6 right-6 p-4 rounded-xl shadow-xl flex items-center gap-3 z-50 ${
                message.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-rose-50 text-rose-700 border border-rose-100'
              }`}
            >
              {message.type === 'success' ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
              <span className="font-medium">{message.text}</span>
              <button 
                onClick={() => setMessage(null)}
                className="hidden md:block p-1 hover:bg-black/5 rounded-lg transition-colors ml-2"
              >
                <X size={16} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Content Area */}
        <div className="space-y-6">
          {loading ? (
            <div className="flex items-center justify-center h-64">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-zinc-900"></div>
            </div>
          ) : (
            <>
              {view === 'dashboard' && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="bg-white p-6 rounded-2xl border border-zinc-200 shadow-sm">
                    <div className="text-zinc-500 text-sm font-medium uppercase tracking-wider mb-2">Total de Itens</div>
                    <div className="text-4xl font-bold">{items.length}</div>
                  </div>
                  <div className="bg-white p-6 rounded-2xl border border-zinc-200 shadow-sm">
                    <div className="text-zinc-500 text-sm font-medium uppercase tracking-wider mb-2">Reservas Ativas</div>
                    <div className="text-4xl font-bold">{reservations.length}</div>
                  </div>
                  <div className="bg-white p-6 rounded-2xl border border-zinc-200 shadow-sm">
                    <div className="text-zinc-500 text-sm font-medium uppercase tracking-wider mb-2">Usuários</div>
                    <div className="text-4xl font-bold">{users.length}</div>
                  </div>

                  <div className="md:col-span-3 bg-white rounded-2xl border border-zinc-200 shadow-sm overflow-hidden">
                    <div className="p-6 border-b border-zinc-100 flex justify-between items-center">
                      <h3 className="font-bold text-lg">Próximas Reservas</h3>
                      <button onClick={() => setView('reservations')} className="hidden md:flex text-zinc-500 hover:text-zinc-900 text-sm font-medium items-center gap-1">
                        Ver todas <ChevronRight size={16} />
                      </button>
                    </div>
                    <div className="divide-y divide-zinc-100">
                      {reservations.slice(0, 5).map(res => (
                        <div key={res.id} className="p-4 flex items-center justify-between hover:bg-zinc-50 transition-colors">
                          <div className="flex items-center gap-4">
                            <div className="w-10 h-10 bg-zinc-100 rounded-full flex items-center justify-center text-zinc-600">
                              <Package size={18} />
                            </div>
                            <div>
                              <div className="font-bold text-zinc-900">
                                {res.items.map(i => i.name).join(", ")}
                              </div>
                              <div className="text-sm text-zinc-500 flex items-center gap-1">
                                <Users size={14} /> {res.user_name}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-4">
                            <div className="text-right">
                              <div className="text-sm font-medium text-zinc-900 flex items-center gap-1 justify-end">
                                <Clock size={14} /> {formatDate(res.start_time)}
                              </div>
                              <div className="text-xs text-zinc-400">até {formatDate(res.end_time)}</div>
                            </div>
                            <div className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                              res.status === 'Planejado' ? 'bg-blue-50 text-blue-600' :
                              res.status === 'Em Andamento' ? 'bg-emerald-50 text-emerald-600' : 'bg-zinc-100 text-zinc-500'
                            }`}>
                              {res.status}
                            </div>
                          </div>
                        </div>
                      ))}
                      {reservations.length === 0 && (
                        <div className="p-12 text-center text-zinc-400">Nenhuma reserva encontrada.</div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {view === 'reservations' && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                  <div className="lg:col-span-1">
                    <div className="bg-white p-4 sm:p-6 rounded-2xl border border-zinc-200 shadow-sm sticky top-8">
                      <h3 className="font-bold text-lg mb-6 flex items-center gap-2">
                        <Calendar size={20} /> Novo Agendamento
                      </h3>
                      <form onSubmit={handleCreateReservation} className="space-y-4">
                        <div>
                          <label className="block text-sm font-medium text-zinc-700 mb-1">Itens / Espaços</label>
                          <div className="max-h-48 overflow-y-auto border border-zinc-200 rounded-xl p-3 space-y-2">
                            {[...items].sort((a, b) => a.name.localeCompare(b.name)).map(item => (
                              <label key={item.id} className="flex items-center gap-2 cursor-pointer hover:bg-zinc-50 p-1 rounded transition-colors">
                                <input 
                                  type="checkbox"
                                  checked={newReservation.item_ids.includes(item.id)}
                                  onChange={e => {
                                    const ids = e.target.checked 
                                      ? [...newReservation.item_ids, item.id]
                                      : newReservation.item_ids.filter(id => id !== item.id);
                                    setNewReservation({...newReservation, item_ids: ids});
                                  }}
                                  className="w-4 h-4 rounded border-zinc-300 text-zinc-900 focus:ring-zinc-900"
                                />
                                <span className="text-sm text-zinc-700">{item.name} <span className="text-zinc-400 text-xs">({item.type})</span></span>
                              </label>
                            ))}
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-zinc-700 mb-1">Usuário</label>
                          <select 
                            required
                            disabled={currentUser.is_admin !== 1}
                            value={newReservation.user_id}
                            onChange={e => setNewReservation({...newReservation, user_id: e.target.value})}
                            className={`w-full px-4 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 focus:border-transparent outline-none transition-all ${currentUser.is_admin !== 1 ? 'bg-zinc-50 cursor-not-allowed' : ''}`}
                          >
                            <option value="">Selecione o usuário</option>
                            {[...users].sort((a, b) => a.name.localeCompare(b.name)).map(user => (
                              <option key={user.id} value={user.id}>{user.name}</option>
                            ))}
                          </select>
                          {currentUser.is_admin !== 1 && (
                            <p className="text-[10px] text-zinc-400 mt-1">Apenas administradores podem reservar para outros usuários.</p>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">Data Início</label>
                            <input 
                              type="date" 
                              required
                              value={newReservation.start_date}
                              onChange={e => setNewReservation({...newReservation, start_date: e.target.value})}
                              className="w-full px-2 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 focus:border-transparent outline-none transition-all text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">Hora Início</label>
                            <input 
                              type="time" 
                              required
                              value={newReservation.start_time}
                              onChange={e => setNewReservation({...newReservation, start_time: e.target.value})}
                              className="w-full px-2 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 focus:border-transparent outline-none transition-all text-sm"
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">Data Fim</label>
                            <input 
                              type="date" 
                              required
                              value={newReservation.end_date}
                              onChange={e => setNewReservation({...newReservation, end_date: e.target.value})}
                              className="w-full px-2 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 focus:border-transparent outline-none transition-all text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">Hora Fim</label>
                            <input 
                              type="time" 
                              required
                              value={newReservation.end_time}
                              onChange={e => setNewReservation({...newReservation, end_time: e.target.value})}
                              className="w-full px-2 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 focus:border-transparent outline-none transition-all text-sm"
                            />
                          </div>
                        </div>

                        {conflicts.length > 0 && (
                          <div className="bg-rose-50 border border-rose-100 p-4 rounded-xl space-y-2">
                            <div className="flex items-center gap-2 text-rose-700 font-bold text-sm">
                              <AlertCircle size={16} /> Conflito de Horário
                            </div>
                            {conflicts.map((c, idx) => (
                              <div key={idx} className="text-xs text-rose-600">
                                <strong>{c.item_name}</strong> já está reservado por <strong>{c.user_name}</strong> das {new Date(c.start_time).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})} às {new Date(c.end_time).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}.
                              </div>
                            ))}
                          </div>
                        )}
                        <button 
                          type="submit"
                          className="w-full bg-zinc-900 text-white py-3 rounded-xl font-bold hover:bg-zinc-800 transition-all shadow-md mt-4"
                        >
                          Confirmar Reserva
                        </button>
                      </form>
                    </div>
                  </div>

                  <div className="lg:col-span-2 space-y-4">
                    <div className="flex items-center justify-between px-2">
                      <h3 className="font-bold text-lg">Histórico de Reservas</h3>
                      <div className="flex gap-3 text-[10px] font-bold uppercase tracking-wider">
                        <div className="flex items-center gap-1.5">
                          <div className="w-2 h-2 rounded-full bg-blue-500"></div>
                          <span className="text-zinc-500">Planejado</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <div className="w-2 h-2 rounded-full bg-emerald-500"></div>
                          <span className="text-zinc-500">Em Andamento</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <div className="w-2 h-2 rounded-full bg-zinc-400"></div>
                          <span className="text-zinc-500">Encerrado</span>
                        </div>
                      </div>
                    </div>
                    {reservations.map(res => (
                      <div key={res.id} className="bg-white p-5 rounded-2xl border border-zinc-200 shadow-sm flex flex-col gap-4 group">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-4">
                            <div className={`w-12 h-12 rounded-xl flex items-center justify-center transition-all ${
                              res.status === 'Planejado' ? 'bg-blue-50 text-blue-600' :
                              res.status === 'Em Andamento' ? 'bg-emerald-50 text-emerald-600' : 'bg-zinc-50 text-zinc-400'
                            }`}>
                              <Calendar size={24} />
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <div className="font-bold text-lg">Reserva #{res.id}</div>
                                <div className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                                  res.status === 'Planejado' ? 'bg-blue-50 text-blue-600' :
                                  res.status === 'Em Andamento' ? 'bg-emerald-50 text-emerald-600' : 'bg-zinc-100 text-zinc-500'
                                }`}>
                                  {res.status}
                                </div>
                              </div>
                              <div className="text-zinc-500 text-sm flex items-center gap-1">
                                <Users size={14} /> {res.user_name}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-4">
                            <div className="text-right">
                              <div className="font-medium text-zinc-900">{formatDate(res.start_time)}</div>
                              <div className="text-xs text-zinc-400">até {formatDate(res.end_time)}</div>
                            </div>
                            <div className="flex items-center gap-2">
                              {(currentUser.is_admin === 1 || res.user_id === currentUser.id) && (
                                <>
                                  {(res.status !== 'Encerrado' || currentUser.is_admin === 1) && (
                                    <>
                                      {res.status !== 'Encerrado' && (
                                        <button 
                                          onClick={() => handleCloseReservation(res.id)}
                                          className="p-2 text-zinc-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-all"
                                          title="Encerrar Reserva"
                                        >
                                          <CheckCircle2 size={20} />
                                        </button>
                                      )}
                                      <button 
                                        onClick={() => {
                                          const start = new Date(res.start_time);
                                          const end = new Date(res.end_time);
                                          setEditingReservation(res);
                                          setEditResData({
                                            start_date: start.toISOString().split('T')[0],
                                            start_time: start.toTimeString().slice(0, 5),
                                            end_date: end.toISOString().split('T')[0],
                                            end_time: end.toTimeString().slice(0, 5),
                                            item_ids: res.items.map(i => i.id)
                                          });
                                        }}
                                        className="p-2 text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg transition-all"
                                        title="Editar Reserva"
                                      >
                                        <Plus size={20} className="rotate-45" />
                                      </button>
                                      <button 
                                        onClick={() => {
                                          setExtendingRes(res);
                                          setExtensionTime(res.end_time);
                                        }}
                                        className="p-2 text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg transition-all"
                                        title="Ampliar Tempo"
                                      >
                                        <Clock size={20} />
                                      </button>
                                      <button 
                                        onClick={() => handleDeleteReservation(res.id)}
                                        className="p-2 text-zinc-300 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition-all"
                                        title="Cancelar Reserva"
                                      >
                                        <Trash2 size={20} />
                                      </button>
                                    </>
                                  )}
                                  {currentUser.is_admin === 1 && (
                                    <button 
                                      onClick={() => {
                                        const user = users.find(u => u.id === res.user_id);
                                        if (user && user.phone) {
                                          const cleanPhone = user.phone.replace(/\D/g, '');
                                          let message = `Olá ${user.name}, gostaria de falar sobre sua reserva #${res.id} (${res.items.map(i => i.name).join(", ")}).`;
                                          if (res.status === 'Encerrado') {
                                            message = `Olá ${user.name}, sua reserva #${res.id} foi encerrada. Por favor, verifique se todos os itens foram devolvidos corretamente.`;
                                          } else if (res.status === 'Em Andamento') {
                                            message = `Olá ${user.name}, sua reserva #${res.id} está em andamento. Tudo certo com os itens?`;
                                          }
                                          const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
                                          window.open(whatsappUrl, '_blank');
                                        } else {
                                          showMessage('Usuário não possui telefone cadastrado.', 'error');
                                        }
                                      }}
                                      className="p-2 text-zinc-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-all"
                                      title="Enviar WhatsApp para Usuário"
                                    >
                                      <MessageSquare size={20} />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {res.items.map(item => (
                            <div key={item.id} className="flex items-center gap-2 bg-zinc-100 px-3 py-1.5 rounded-lg text-sm group/item">
                              <Package size={14} className="text-zinc-400" />
                              <span className="font-medium text-zinc-700">{item.name}</span>
                              {(currentUser.is_admin === 1 || res.user_id === currentUser.id) && (
                                <button 
                                  onClick={() => handleRemoveItemFromReservation(res.id, item.id)}
                                  className="text-zinc-400 hover:text-rose-500 transition-colors ml-1"
                                  title="Remover item"
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                    {reservations.length === 0 && (
                      <div className="bg-white p-12 rounded-2xl border border-zinc-200 border-dashed text-center text-zinc-400">
                        Nenhuma reserva registrada.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {view === 'items' && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                  {currentUser?.is_admin && (
                    <div className="lg:col-span-1">
                      <div className="bg-white p-6 rounded-2xl border border-zinc-200 shadow-sm sticky top-8">
                        <h3 className="font-bold text-lg mb-6 flex items-center gap-2">
                          <Plus size={20} /> Novo Item
                        </h3>
                        <form onSubmit={handleCreateItem} className="space-y-4">
                          <div className="flex flex-col items-center gap-4 mb-6">
                            <div className="w-full h-48 bg-zinc-100 rounded-xl border-2 border-dashed border-zinc-200 flex flex-col items-center justify-center overflow-hidden relative group">
                              {newItem.photo ? (
                                <img src={newItem.photo} alt="Preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                              ) : (
                                <>
                                  <Plus size={24} className="text-zinc-400" />
                                  <span className="text-[10px] text-zinc-400 font-bold uppercase">Foto do Item</span>
                                </>
                              )}
                              <input 
                                type="file" 
                                accept=".jpg,.jpeg"
                                onChange={e => handleFileChange(e, (base64) => setNewItem({...newItem, photo: base64}))}
                                className="absolute inset-0 opacity-0 cursor-pointer"
                              />
                            </div>
                            <p className="text-[10px] text-zinc-400">JPG, Máx 10MB</p>
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-zinc-700 mb-1">Nome do Item</label>
                            <input 
                              type="text" 
                              required
                              placeholder="Ex: Projetor Epson, Sala 04..."
                              value={newItem.name}
                              onChange={e => setNewItem({...newItem, name: e.target.value})}
                              className="w-full px-4 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 focus:border-transparent outline-none transition-all"
                            />
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-zinc-700 mb-1">Tipo</label>
                            <select 
                              required
                              value={newItem.type}
                              onChange={e => setNewItem({...newItem, type: e.target.value})}
                              className="w-full px-4 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 focus:border-transparent outline-none transition-all"
                            >
                              <option value="equipment">Equipamento</option>
                              <option value="space">Espaço / Sala</option>
                              <option value="resource">Recurso</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-zinc-700 mb-1">Descrição</label>
                            <textarea 
                              rows={3}
                              placeholder="Detalhes adicionais..."
                              value={newItem.description}
                              onChange={e => setNewItem({...newItem, description: e.target.value})}
                              className="w-full px-4 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 focus:border-transparent outline-none transition-all resize-none"
                            />
                          </div>
                          <button 
                            type="submit"
                            className="w-full bg-zinc-900 text-white py-3 rounded-xl font-bold hover:bg-zinc-800 transition-all shadow-md mt-4"
                          >
                            Cadastrar Item
                          </button>
                        </form>
                      </div>
                    </div>
                  )}

                  <div className={`${currentUser.is_admin === 1 ? 'lg:col-span-2' : 'lg:col-span-3'} grid grid-cols-1 md:grid-cols-2 gap-4`}>
                    {[...items].sort((a, b) => a.name.localeCompare(b.name)).map(item => (
                      <div key={item.id} className="bg-white rounded-2xl border border-zinc-200 shadow-sm hover:border-zinc-400 transition-all overflow-hidden flex flex-col">
                        {item.photo && (
                          <div className="w-full h-40 overflow-hidden border-b border-zinc-100">
                            <img src={item.photo} alt={item.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                          </div>
                        )}
                        <div className="p-6 flex-1">
                          <div className="flex justify-between items-start mb-4">
                            <div className={`px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider ${
                              item.type === 'equipment' ? 'bg-blue-50 text-blue-600' : 
                              item.type === 'space' ? 'bg-purple-50 text-purple-600' : 'bg-amber-50 text-amber-600'
                            }`}>
                              {item.type === 'equipment' ? 'Equipamento' : item.type === 'space' ? 'Espaço' : 'Recurso'}
                            </div>
                            <div className="flex items-center gap-2">
                              {currentUser?.is_admin && (
                                <>
                                  <button 
                                    onClick={() => setEditingItem(item)}
                                    className="p-1 text-zinc-400 hover:text-zinc-900 transition-all"
                                    title="Editar Item"
                                  >
                                    <Plus size={16} className="rotate-45" />
                                  </button>
                                  <button 
                                    onClick={() => handleDeleteItem(item.id)}
                                    className="p-1 text-zinc-300 hover:text-rose-500 transition-all"
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                </>
                              )}
                              <Package size={20} className="text-zinc-300" />
                            </div>
                          </div>
                          <h4 className="font-bold text-lg mb-1">{item.name}</h4>
                          <div className="flex items-center gap-2 mb-3">
                            <div className={`w-2 h-2 rounded-full ${
                              item.current_status === 'Em Andamento' ? 'bg-emerald-500 animate-pulse' : 
                              item.current_status === 'Planejado' ? 'bg-blue-500' : 'bg-zinc-300'
                            }`} />
                            <span className={`text-xs font-medium ${
                              item.current_status === 'Em Andamento' ? 'text-emerald-600' : 
                              item.current_status === 'Planejado' ? 'text-blue-600' : 'text-zinc-500'
                            }`}>
                              {item.current_status === 'Em Andamento' ? 'Em Uso' : 
                               item.current_status === 'Planejado' ? 'Reservado' : 'Disponível'}
                            </span>
                          </div>
                          <p className="text-zinc-500 text-sm line-clamp-2">{item.description || 'Sem descrição.'}</p>
                        </div>
                      </div>
                    ))}
                    {items.length === 0 && (
                      <div className="col-span-2 bg-white p-12 rounded-2xl border border-zinc-200 border-dashed text-center text-zinc-400">
                        Nenhum item cadastrado.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {view === 'users' && currentUser?.is_admin && (
                <div className="mb-8 flex justify-between items-center">
                  <h2 className="text-2xl font-bold text-zinc-900">Gerenciar Usuários</h2>
                  <div className="flex gap-2">
                    {showResetConfirm ? (
                      <div className="flex items-center gap-2 bg-rose-50 p-1 rounded-xl border border-rose-100">
                        <span className="text-[10px] font-bold text-rose-600 px-2 uppercase tracking-wider">Tem certeza?</span>
                        <button 
                          onClick={handleResetDatabase}
                          className="px-3 py-1.5 bg-rose-600 text-white rounded-lg text-xs font-bold hover:bg-rose-700 transition-all"
                        >
                          Sim, Apagar Tudo
                        </button>
                        <button 
                          onClick={() => setShowResetConfirm(false)}
                          className="px-3 py-1.5 bg-zinc-200 text-zinc-600 rounded-lg text-xs font-bold hover:bg-zinc-300 transition-all"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button 
                        onClick={() => setShowResetConfirm(true)}
                        className="px-4 py-2 bg-rose-50 text-rose-600 rounded-xl text-sm font-bold hover:bg-rose-100 transition-all border border-rose-100 flex items-center gap-2"
                      >
                        <Trash2 size={16} />
                        Reiniciar Sistema
                      </button>
                    )}
                  </div>
                </div>
              )}

              {view === 'users' && currentUser?.is_admin && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                  <div className="lg:col-span-1">
                    <div className="bg-white p-6 rounded-2xl border border-zinc-200 shadow-sm sticky top-8">
                      <h3 className="font-bold text-lg mb-6 flex items-center gap-2">
                        <UserPlus size={20} /> Novo Usuário
                      </h3>
                      <form onSubmit={handleRegister} className="space-y-4">
                        <div className="flex flex-col items-center gap-4 mb-6">
                          <div className="w-24 h-32 bg-zinc-100 rounded-xl border-2 border-dashed border-zinc-200 flex flex-col items-center justify-center overflow-hidden relative group">
                            {newUser.photo ? (
                              <img src={newUser.photo} alt="Preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                            ) : (
                              <>
                                <Plus size={24} className="text-zinc-400" />
                                <span className="text-[10px] text-zinc-400 font-bold uppercase">Foto 3x4</span>
                              </>
                            )}
                            <input 
                              type="file" 
                              accept=".jpg,.jpeg"
                              onChange={e => handleFileChange(e, (base64) => setNewUser({...newUser, photo: base64}))}
                              className="absolute inset-0 opacity-0 cursor-pointer"
                            />
                          </div>
                          <p className="text-[10px] text-zinc-400">JPG, Máx 10MB</p>
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-zinc-700 mb-1">Nome Completo</label>
                          <input 
                            type="text" 
                            required
                            placeholder="Nome do usuário..."
                            value={newUser.name}
                            onChange={e => setNewUser({...newUser, name: e.target.value})}
                            className="w-full px-4 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 focus:border-transparent outline-none transition-all"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-zinc-700 mb-1">Nome Social (Opcional)</label>
                          <input 
                            type="text" 
                            placeholder="Como prefere ser chamado..."
                            value={newUser.social_name}
                            onChange={e => setNewUser({...newUser, social_name: e.target.value})}
                            className="w-full px-4 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 focus:border-transparent outline-none transition-all"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-zinc-700 mb-1">E-mail</label>
                          <input 
                            type="email" 
                            required
                            placeholder="email@escola.com"
                            value={newUser.email}
                            onChange={e => setNewUser({...newUser, email: e.target.value})}
                            className="w-full px-4 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 focus:border-transparent outline-none transition-all"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-zinc-700 mb-1">Perfil</label>
                          <select 
                            value={newUser.role}
                            onChange={e => setNewUser({...newUser, role: e.target.value})}
                            className="w-full px-4 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 focus:border-transparent outline-none transition-all"
                          >
                            <option value="Usuário Padrão">Usuário Padrão</option>
                            <option value="Administrador">Administrador</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-zinc-700 mb-1">Função</label>
                          <input 
                            type="text" 
                            required
                            placeholder="Ex: Professor, Coordenador..."
                            value={newUser.function}
                            onChange={e => setNewUser({...newUser, function: e.target.value})}
                            className="w-full px-4 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 focus:border-transparent outline-none transition-all"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-zinc-700 mb-1">Celular</label>
                          <input 
                            type="text" 
                            required
                            placeholder="(99)99999-9999"
                            value={newUser.phone}
                            onChange={e => setNewUser({...newUser, phone: maskPhone(e.target.value)})}
                            className="w-full px-4 py-2 rounded-xl border border-zinc-200 focus:ring-2 focus:ring-zinc-900 focus:border-transparent outline-none transition-all"
                          />
                        </div>
                        <button 
                          type="submit"
                          className="w-full bg-zinc-900 text-white py-3 rounded-xl font-bold hover:bg-zinc-800 transition-all shadow-md mt-4"
                        >
                          Pré-cadastrar Usuário
                        </button>
                      </form>
                    </div>
                  </div>

                  <div className="lg:col-span-2 bg-white rounded-2xl border border-zinc-200 shadow-sm overflow-hidden">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-zinc-50 border-b border-zinc-100">
                          <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider text-zinc-500">Nome</th>
                          <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider text-zinc-500">Função</th>
                          <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider text-zinc-500">Contato</th>
                          <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider text-zinc-500">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100">
                        {[...users].sort((a, b) => a.name.localeCompare(b.name)).map(user => (
                          <tr key={user.id} className="hover:bg-zinc-50 transition-colors">
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-12 bg-zinc-100 rounded border border-zinc-200 overflow-hidden flex-shrink-0">
                                  {user.photo ? (
                                    <img src={user.photo} alt={user.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center text-zinc-300">
                                      <Users size={16} />
                                    </div>
                                  )}
                                </div>
                                <div>
                                  <div className="font-bold text-zinc-900">
                                    {user.social_name ? (
                                      <span>{user.social_name} <span className="text-[10px] font-normal text-zinc-400">({user.name})</span></span>
                                    ) : (
                                      user.name
                                    )}
                                  </div>
                                  <div className="text-xs text-zinc-400">{user.email}</div>
                                </div>
                              </div>
                            </td>
                            <td className="px-6 py-4 text-zinc-500 text-sm">
                              <div className="font-medium text-zinc-700">{user.role}</div>
                              <div className="text-xs">{user.function}</div>
                            </td>
                            <td className="px-6 py-4 text-zinc-500 text-sm">{user.phone}</td>
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-2">
                                {(currentUser?.is_admin || user.id === currentUser?.id) && (
                                  <button 
                                    onClick={() => setEditingUser(user)}
                                    className="text-zinc-400 hover:text-zinc-900 transition-colors"
                                  >
                                    Editar
                                  </button>
                                )}
                                {currentUser?.is_admin && user.id !== currentUser?.id && (
                                  <button 
                                    onClick={() => handleDeleteUser(user.id)}
                                    className="text-zinc-300 hover:text-rose-500 transition-colors ml-2"
                                  >
                                    Excluir
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                        {users.length === 0 && (
                          <tr>
                            <td colSpan={4} className="px-6 py-12 text-center text-zinc-400">Nenhum usuário cadastrado.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
        {/* Modals */}
        <AnimatePresence>
          {editingUser && (
            <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-white p-8 rounded-3xl shadow-2xl w-full max-w-md border border-zinc-200"
              >
                <h3 className="text-xl font-bold mb-6">Editar Usuário</h3>
                <form onSubmit={handleUpdateUser} className="space-y-4">
                  <div className="flex flex-col items-center gap-4 mb-4">
                    <div className="w-24 h-32 bg-zinc-100 rounded-xl border-2 border-dashed border-zinc-200 flex flex-col items-center justify-center overflow-hidden relative group">
                      {editingUser.photo ? (
                        <img src={editingUser.photo} alt="Preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        <>
                          <Plus size={24} className="text-zinc-400" />
                          <span className="text-[10px] text-zinc-400 font-bold uppercase">Foto 3x4</span>
                        </>
                      )}
                      <input 
                        type="file" 
                        accept=".jpg,.jpeg"
                        onChange={e => handleFileChange(e, (base64) => setEditingUser({...editingUser, photo: base64}))}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 mb-1">Nome</label>
                    <input 
                      type="text" 
                      required
                      value={editingUser.name}
                      onChange={e => setEditingUser({...editingUser, name: e.target.value})}
                      className="w-full px-4 py-2 rounded-xl border border-zinc-200 outline-none focus:ring-2 focus:ring-zinc-900"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 mb-1">Nome Social</label>
                    <input 
                      type="text" 
                      value={editingUser.social_name || ''}
                      onChange={e => setEditingUser({...editingUser, social_name: e.target.value})}
                      className="w-full px-4 py-2 rounded-xl border border-zinc-200 outline-none focus:ring-2 focus:ring-zinc-900"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 mb-1">E-mail</label>
                    <input 
                      type="email" 
                      required
                      value={editingUser.email}
                      onChange={e => setEditingUser({...editingUser, email: e.target.value})}
                      className="w-full px-4 py-2 rounded-xl border border-zinc-200 outline-none focus:ring-2 focus:ring-zinc-900"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 mb-1">Celular</label>
                    <input 
                      type="text" 
                      required
                      value={editingUser.phone}
                      onChange={e => setEditingUser({...editingUser, phone: maskPhone(e.target.value)})}
                      className="w-full px-4 py-2 rounded-xl border border-zinc-200 outline-none focus:ring-2 focus:ring-zinc-900"
                    />
                  </div>
                  {currentUser.is_admin === 1 && (
                    <div>
                      <label className="block text-sm font-medium text-zinc-700 mb-1">Perfil</label>
                      <select 
                        value={editingUser.role}
                        onChange={e => setEditingUser({...editingUser, role: e.target.value})}
                        className="w-full px-4 py-2 rounded-xl border border-zinc-200 outline-none focus:ring-2 focus:ring-zinc-900"
                      >
                        <option value="Usuário Padrão">Usuário Padrão</option>
                        <option value="Administrador">Administrador</option>
                      </select>
                    </div>
                  )}
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 mb-1">Função</label>
                    <input 
                      type="text" 
                      required
                      value={editingUser.function || ''}
                      onChange={e => setEditingUser({...editingUser, function: e.target.value})}
                      className="w-full px-4 py-2 rounded-xl border border-zinc-200 outline-none focus:ring-2 focus:ring-zinc-900"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 mb-1">Nova Senha (deixe em branco para manter)</label>
                    <input 
                      type="password" 
                      placeholder="••••••••"
                      value={editingUser.password || ''}
                      onChange={e => setEditingUser({...editingUser, password: e.target.value})}
                      className="w-full px-4 py-2 rounded-xl border border-zinc-200 outline-none focus:ring-2 focus:ring-zinc-900"
                    />
                  </div>
                  <div className="flex gap-3 pt-4">
                    <button 
                      type="button"
                      onClick={() => setEditingUser(null)}
                      className="flex-1 px-4 py-2 border border-zinc-200 rounded-xl font-medium hover:bg-zinc-50 transition-all"
                    >
                      Cancelar
                    </button>
                    <button 
                      type="submit"
                      className="flex-1 px-4 py-2 bg-zinc-900 text-white rounded-xl font-bold hover:bg-zinc-800 transition-all"
                    >
                      Salvar
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}

          {editingItem && (
            <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-white p-8 rounded-3xl shadow-2xl w-full max-w-md border border-zinc-200"
              >
                <h3 className="text-xl font-bold mb-6">Editar Item</h3>
                <form onSubmit={handleUpdateItem} className="space-y-4">
                  <div className="flex flex-col items-center gap-4 mb-6">
                    <div className="w-full h-48 bg-zinc-100 rounded-xl border-2 border-dashed border-zinc-200 flex flex-col items-center justify-center overflow-hidden relative group">
                      {editingItem.photo ? (
                        <img src={editingItem.photo} alt="Preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        <>
                          <Plus size={24} className="text-zinc-400" />
                          <span className="text-[10px] text-zinc-400 font-bold uppercase">Foto do Item</span>
                        </>
                      )}
                      <input 
                        type="file" 
                        accept=".jpg,.jpeg"
                        onChange={e => handleFileChange(e, (base64) => setEditingItem({...editingItem, photo: base64}))}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 mb-1">Nome do Item</label>
                    <input 
                      type="text" 
                      required
                      value={editingItem.name}
                      onChange={e => setEditingItem({...editingItem, name: e.target.value})}
                      className="w-full px-4 py-2 rounded-xl border border-zinc-200 outline-none focus:ring-2 focus:ring-zinc-900"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 mb-1">Tipo</label>
                    <select 
                      required
                      value={editingItem.type}
                      onChange={e => setEditingItem({...editingItem, type: e.target.value})}
                      className="w-full px-4 py-2 rounded-xl border border-zinc-200 outline-none focus:ring-2 focus:ring-zinc-900"
                    >
                      <option value="equipment">Equipamento</option>
                      <option value="space">Espaço / Sala</option>
                      <option value="resource">Recurso</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 mb-1">Descrição</label>
                    <textarea 
                      rows={3}
                      value={editingItem.description || ''}
                      onChange={e => setEditingItem({...editingItem, description: e.target.value})}
                      className="w-full px-4 py-2 rounded-xl border border-zinc-200 outline-none focus:ring-2 focus:ring-zinc-900 resize-none"
                    />
                  </div>
                  <div className="flex gap-3 pt-4">
                    <button 
                      type="button"
                      onClick={() => setEditingItem(null)}
                      className="flex-1 px-4 py-2 border border-zinc-200 rounded-xl font-medium hover:bg-zinc-50 transition-all"
                    >
                      Cancelar
                    </button>
                    <button 
                      type="submit"
                      className="flex-1 px-4 py-2 bg-zinc-900 text-white rounded-xl font-bold hover:bg-zinc-800 transition-all"
                    >
                      Salvar
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}

          {editingReservation && (
            <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-white p-6 sm:p-8 rounded-3xl shadow-2xl w-full max-w-lg border border-zinc-200 overflow-y-auto max-h-[90vh]"
              >
                <h3 className="text-xl font-bold mb-6">Editar Reserva #{editingReservation.id}</h3>
                <form onSubmit={handleUpdateReservation} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 mb-1">Itens / Espaços</label>
                    <div className="max-h-48 overflow-y-auto border border-zinc-200 rounded-xl p-3 space-y-2">
                      {[...items].sort((a, b) => a.name.localeCompare(b.name)).map(item => (
                        <label key={item.id} className="flex items-center gap-2 cursor-pointer hover:bg-zinc-50 p-1 rounded transition-colors">
                          <input 
                            type="checkbox"
                            checked={editResData.item_ids.includes(item.id)}
                            onChange={e => {
                              const ids = e.target.checked 
                                ? [...editResData.item_ids, item.id]
                                : editResData.item_ids.filter(id => id !== item.id);
                              setEditResData({...editResData, item_ids: ids});
                            }}
                            className="w-4 h-4 rounded border-zinc-300 text-zinc-900 focus:ring-zinc-900"
                          />
                          <span className="text-sm text-zinc-700">{item.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">Data Início</label>
                      <input 
                        type="date" 
                        required
                        value={editResData.start_date}
                        onChange={e => setEditResData({...editResData, start_date: e.target.value})}
                        className="w-full px-2 py-2 rounded-xl border border-zinc-200 outline-none focus:ring-2 focus:ring-zinc-900 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">Hora Início</label>
                      <input 
                        type="time" 
                        required
                        value={editResData.start_time}
                        onChange={e => setEditResData({...editResData, start_time: e.target.value})}
                        className="w-full px-2 py-2 rounded-xl border border-zinc-200 outline-none focus:ring-2 focus:ring-zinc-900 text-sm"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">Data Fim</label>
                      <input 
                        type="date" 
                        required
                        value={editResData.end_date}
                        onChange={e => setEditResData({...editResData, end_date: e.target.value})}
                        className="w-full px-2 py-2 rounded-xl border border-zinc-200 outline-none focus:ring-2 focus:ring-zinc-900 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">Hora Fim</label>
                      <input 
                        type="time" 
                        required
                        value={editResData.end_time}
                        onChange={e => setEditResData({...editResData, end_time: e.target.value})}
                        className="w-full px-2 py-2 rounded-xl border border-zinc-200 outline-none focus:ring-2 focus:ring-zinc-900 text-sm"
                      />
                    </div>
                  </div>

                  {editConflicts.length > 0 && (
                    <div className="bg-rose-50 border border-rose-100 p-4 rounded-xl space-y-2">
                      <div className="flex items-center gap-2 text-rose-700 font-bold text-sm">
                        <AlertCircle size={16} /> Conflito de Horário
                      </div>
                      {editConflicts.map((c, idx) => (
                        <div key={idx} className="text-xs text-rose-600">
                          <strong>{c.item_name}</strong> já está reservado por <strong>{c.user_name}</strong> das {new Date(c.start_time).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})} às {new Date(c.end_time).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}.
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex gap-3 pt-4">
                    <button 
                      type="button"
                      onClick={() => setEditingReservation(null)}
                      className="flex-1 px-4 py-2 border border-zinc-200 rounded-xl font-medium hover:bg-zinc-50 transition-all"
                    >
                      Cancelar
                    </button>
                    <button 
                      type="submit"
                      className="flex-1 px-4 py-2 bg-zinc-900 text-white rounded-xl font-bold hover:bg-zinc-800 transition-all"
                    >
                      Salvar Alterações
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}

          {extendingRes && (
            <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-white p-8 rounded-3xl shadow-2xl w-full max-w-md border border-zinc-200"
              >
                <h3 className="text-xl font-bold mb-2">Ampliar Reserva</h3>
                <p className="text-zinc-500 text-sm mb-6">Selecione o novo horário de término para os itens: <span className="font-bold text-zinc-900">{extendingRes.items.map(i => i.name).join(", ")}</span></p>
                <form onSubmit={handleExtendReservation} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 mb-1">Novo Horário de Término</label>
                    <input 
                      type="datetime-local" 
                      required
                      value={extensionTime}
                      onChange={e => setExtensionTime(e.target.value)}
                      className="w-full px-4 py-2 rounded-xl border border-zinc-200 outline-none focus:ring-2 focus:ring-zinc-900"
                    />
                  </div>
                  <div className="flex gap-3 pt-4">
                    <button 
                      type="button"
                      onClick={() => setExtendingRes(null)}
                      className="flex-1 px-4 py-2 border border-zinc-200 rounded-xl font-medium hover:bg-zinc-50 transition-all"
                    >
                      Cancelar
                    </button>
                    <button 
                      type="submit"
                      className="flex-1 px-4 py-2 bg-zinc-900 text-white rounded-xl font-bold hover:bg-zinc-800 transition-all"
                    >
                      Confirmar
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </main>
      {/* Copyright */}
      <div className="fixed bottom-4 right-4 text-[10px] text-zinc-400 font-medium z-50 pointer-events-none">
        © 2026 ReservaEscola | by Ricardo Albuquerque
      </div>
    </div>
  );
}
