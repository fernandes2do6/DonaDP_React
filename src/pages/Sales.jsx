import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useData } from '../contexts/DataContext';
import { parseCurrency, formatCurrency, formatDateForDisplay, generateBillingMessage } from '../utils/formatters';
import { Plus, MagnifyingGlass, Trash, PencilSimple, WhatsappLogo, Funnel, X, CheckCircle, ListChecks, CaretDown, CaretUp } from 'phosphor-react';
import Modal from '../components/Modal';
import SalesForm from '../components/SalesForm';
import { doc, deleteDoc, writeBatch, collection, updateDoc } from 'firebase/firestore';
import { db } from '../services/firebase';
import GlassCard from '../components/GlassCard';
import ClientDetail from '../components/ClientDetail';

const Sales = () => {
    const { vendas, financeiro, loading, clientes } = useData(); // Extract clientes
    const [searchTerm, setSearchTerm] = useState('');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingSale, setEditingSale] = useState(null);
    const [selectedSales, setSelectedSales] = useState(new Set());
    const [expandedPgoId, setExpandedPgoId] = useState(null);
    const [viewingClient, setViewingClient] = useState(null);

    const [activeModule, setActiveModule] = useState('menu'); // 'menu' | 'vendas' | 'pgos'

    // Force gateway menu if navigated from BottomNav or invalid state
    const location = useLocation();
    useEffect(() => {
        if (location.state?.resetMenu) {
            setActiveModule('menu');
            setViewingClient(null);
        }
    }, [location.state?.resetMenu]);

    // Filter State
    const [filterType, setFilterType] = useState('all'); // all, Venda, PGO, PAGO, PENDENTE
    const [selectedMonth, setSelectedMonth] = useState(() => String(new Date().getMonth() + 1));
    const [selectedDay, setSelectedDay] = useState('');

    // Handle Module Switch
    const navigateToModule = (moduleType) => {
        setActiveModule(moduleType);
        if (moduleType === 'vendas') {
            setFilterType('all');
        } else if (moduleType === 'pgos') {
            setFilterType('PGO');
        }
    };

    // Date parsing helper (DD/MM/YYYY or YYYY-MM-DD)
    const parseDateHelper = (dateStr) => {
        if (!dateStr || typeof dateStr !== 'string') return null;
        let parts = dateStr.split('/');
        if (parts.length === 3) return new Date(parts[2], parts[1] - 1, parts[0]);
        parts = dateStr.split('-');
        if (parts.length === 3) return new Date(parts[0], parts[1] - 1, parts[2]);
        return null;
    };

    // Available days for selected month
    const availableDays = Array.from(new Set(
        vendas.map(v => {
            const d = parseDateHelper(v.dataPagamento || v.data);
            if (!d) return null;
            if (selectedMonth !== 'all' && (d.getMonth() + 1).toString() === selectedMonth && d.getFullYear() === 2026) {
                return String(d.getDate()).padStart(2, '0');
            }
            return null;
        }).filter(Boolean)
    )).sort((a,b) => parseInt(a) - parseInt(b));

    const filteredVendas = vendas.filter(v => {
        const cText = (v.cliente || '').toString().toLowerCase();
        const dText = (v.produtoDesc || '').toString().toLowerCase();
        const sText = searchTerm.toLowerCase();

        const matchesSearch = cText.includes(sText) || dText.includes(sText);

        const d = parseDateHelper(v.dataPagamento || v.data);
        
        if (selectedMonth !== 'all') {
            if (!d) return false;
            // Filtro focado em 2026 como pedido pelo usuário
            if (d.getFullYear() !== 2026) return false;
            if ((d.getMonth() + 1).toString() !== selectedMonth) return false;
            
            if (selectedDay) {
                if (String(d.getDate()).padStart(2, '0') !== selectedDay) return false;
            }
        }

        const type = v.tipo || 'Venda';
        
        // Em Vendas, escodemos PGOs completamente se 'all'
        if (activeModule === 'vendas') {
            if (filterType === 'all') return matchesSearch && type !== 'PGO';
            if (filterType === 'Venda') return matchesSearch && type !== 'PGO';
            if (filterType === 'PAGO') return matchesSearch && type !== 'PGO' && v.status === 'Pago';
            if (filterType === 'PENDENTE') return matchesSearch && type !== 'PGO' && v.status !== 'Pago';
        }
        
        // Em Pagamentos, forçamos sempre PGO
        if (activeModule === 'pgos') {
            return matchesSearch && type === 'PGO';
        }

        // Dropthrough standard (pra garantir)
        return matchesSearch && type === filterType;
    });

    if (filterType === 'PAGO' || filterType === 'PENDENTE') {
        filteredVendas.sort((a, b) => {
            const nameA = (a.cliente || '').toString().toLowerCase();
            const nameB = (b.cliente || '').toString().toLowerCase();
            return nameA.localeCompare(nameB);
        });
    }

    // Total das vendas filtradas
    const totalVendas = filteredVendas.reduce((acc, v) => {
        if (v.tipo === 'PGO') {
            const linkedSales = vendas.filter(s => s.pgoId === v.id);
            const aggCost = linkedSales.reduce((a, s) => a + parseCurrency(s.custo), 0);
            return acc + (aggCost > 0 ? aggCost : parseCurrency(v.total));
        }
        return acc + parseCurrency(v.total);
    }, 0);
    const totalCusto = filteredVendas.reduce((acc, v) => acc + parseCurrency(v.custo), 0);
    const totalLucro = activeModule === 'pgos' ? 0 : totalVendas - totalCusto;

    // --- ACTIONS ---
    const openNewSale = () => { setEditingSale(null); setIsModalOpen(true); };
    const openEditSale = (sale) => { setEditingSale(sale); setIsModalOpen(true); };

    // Delete Logic (Cascade)
    const cascadeDeleteFinanceiro = async (vendaId) => {
        if (!vendaId || typeof vendaId !== 'string') return;
        const prefix = vendaId.slice(0, 4);
        const safeFinanceiro = Array.isArray(financeiro) ? financeiro : [];
        const linked = safeFinanceiro.filter(f => f && f.ref && typeof f.ref === 'string' && f.ref.includes(prefix));
        
        for (const f of linked) {
            try {
                await deleteDoc(doc(db, 'financeiro', f.id));
            } catch (err) {
                console.error("Erro ao apagar financeiro vinculado:", err);
            }
        }
    };

    const handleTogglePaymentStatus = async (sale, e) => {
        e.stopPropagation();
        const newStatus = sale.status === 'Pago' ? 'Pendente' : 'Pago';
        const updates = { status: newStatus };
        
        if (newStatus === 'Pago') {
            const now = new Date();
            const yyyy = now.getFullYear();
            const mm = String(now.getMonth() + 1).padStart(2, '0');
            const dd = String(now.getDate()).padStart(2, '0');
            updates.dataPago = `${yyyy}-${mm}-${dd}`;
        } else {
            updates.dataPago = '';
        }

        try {
            await updateDoc(doc(db, 'vendas', sale.id), updates);
            
            const prefix = sale.id.slice(0, 4);
            const safeFinanceiro = Array.isArray(financeiro) ? financeiro : [];
            const linked = safeFinanceiro.filter(f => f && f.ref && typeof f.ref === 'string' && f.ref.includes(prefix));
            
            for (const f of linked) {
                try {
                    await updateDoc(doc(db, 'financeiro', f.id), { status: newStatus });
                } catch (err) {
                    console.error("Erro ao atualizar status do financeiro:", err);
                }
            }
        } catch (error) {
            console.error("Erro ao atualizar status:", error);
            alert("Erro ao atualizar status da venda.");
        }
    };

    const handleDelete = async (id, e) => {
        e.stopPropagation();
        if (window.confirm('Tem certeza que deseja apagar esta venda?')) {
            try {
                await cascadeDeleteFinanceiro(id);
            } catch (error) {
                console.error("Error in cascade: ", error);
            }

            try {
                await deleteDoc(doc(db, 'vendas', id));
            } catch (error) {
                alert('Erro na exclusão da venda: ' + error.message);
            }
        }
    };

    // Selection Logic
    const toggleSaleSelection = (saleId) => {
        const newSelected = new Set(selectedSales);
        if (newSelected.has(saleId)) newSelected.delete(saleId);
        else newSelected.add(saleId);
        setSelectedSales(newSelected);
    };

    const allSelected = filteredVendas.length > 0 && filteredVendas.every(v => selectedSales.has(v.id));
    const handleSelectAll = () => {
        if (allSelected) {
            setSelectedSales(new Set());
        } else {
            setSelectedSales(new Set(filteredVendas.map(v => v.id)));
        }
    };

    const handleDeleteSelected = async () => {
        if (selectedSales.size === 0) return;
        if (window.confirm(`Tem certeza que deseja apagar ${selectedSales.size} registros e seus financeiros vinculados?`)) {
            try {
                const batch = writeBatch(db);
                const safeFinanceiro = Array.isArray(financeiro) ? financeiro : [];

                selectedSales.forEach(vendaId => {
                    batch.delete(doc(db, 'vendas', vendaId));
                    if (vendaId && typeof vendaId === 'string') {
                        const prefix = vendaId.slice(0, 4);
                        const linked = safeFinanceiro.filter(f => f && f.ref && typeof f.ref === 'string' && f.ref.includes(prefix));
                        linked.forEach(f => {
                            batch.delete(doc(db, 'financeiro', f.id));
                        });
                    }
                });

                await batch.commit();
                setSelectedSales(new Set());
                alert(`${selectedSales.size} registros removidos com sucesso!`);
            } catch (error) {
                alert('Erro na exclusão em massa: ' + error.message);
            }
        }
    };

    const handleCreatePGO = async () => {
        const salesList = vendas.filter(v => selectedSales.has(v.id));
        const name = prompt(`Criar Pagamento com ${salesList.length} itens. Nome do Pagamento:`);
        if (!name) return;

        try {
            const batch = writeBatch(db);
            const totalVal = salesList.reduce((acc, s) => acc + parseCurrency(s.total), 0);
            const totalCost = salesList.reduce((acc, s) => acc + (s.custo ? parseCurrency(s.custo) : 0), 0);

            const pgoRef = doc(collection(db, "vendas"));
            batch.set(pgoRef, {
                tipo: 'PGO',
                cliente: name,
                produtoDesc: `Agrupamento de ${salesList.length} itens`,
                marca: 'Diversos',
                total: formatCurrency(totalVal),
                custo: formatCurrency(totalCost),
                data: new Date().toISOString().split('T')[0],
                timestamp: Date.now()
            });

            salesList.forEach(sale => {
                const saleRef = doc(db, "vendas", sale.id);
                batch.update(saleRef, { pgoId: pgoRef.id }); 
            });

            await batch.commit();
            alert('Pagamento Criado com Sucesso!');
            setSelectedSales(new Set());
            navigateToModule('pgos');
        } catch (error) {
            alert("Erro: " + error.message);
        }
    };


    if (loading) return <div className="text-center text-brand-orange mt-10">Carregando...</div>;

    // --- GATEWAY MENU VIEW ---
    if (activeModule === 'menu') {
        return (
            <div className="pb-24 space-y-6 pt-6">
                <div className="text-center space-y-2 mb-8 mt-4">
                    <h1 className="text-2xl font-bold text-light-text">Gestão Financeira</h1>
                    <p className="text-light-muted text-sm">Selecione o módulo que deseja acessar</p>
                </div>

                <div className="grid grid-cols-1 gap-4 px-4 max-w-sm mx-auto">
                    <button
                        onClick={() => navigateToModule('vendas')}
                        className="group flex flex-col items-center justify-center p-8 rounded-3xl bg-light-surface border border-brand-orange/20 hover:border-brand-orange transition-all hover:bg-brand-orange/5 shadow-lg relative overflow-hidden active:scale-95 cursor-pointer"
                    >
                        <div className="absolute inset-0 bg-brand-orange/5 opacity-0 group-hover:opacity-100 transition-opacity" />
                        <div className="w-16 h-16 rounded-2xl bg-brand-orange/20 flex items-center justify-center mb-4 text-brand-orange group-hover:scale-110 transition-transform">
                            <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" fill="currentColor" viewBox="0 0 256 256"><path d="M216,40H40A16,16,0,0,0,24,56V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A16,16,0,0,0,216,40Zm0,16V72H40V56ZM40,200V88H216V200ZM176,128a8,8,0,0,1-8,8H88a8,8,0,0,1,0-16h80A8,8,0,0,1,176,128Zm-40,32a8,8,0,0,1-8,8H88a8,8,0,0,1,0-16h40A8,8,0,0,1,136,160Z"></path></svg>
                        </div>
                        <h2 className="text-xl font-bold text-light-text mb-2">Vendas</h2>
                        <p className="text-xs text-light-muted text-center leading-relaxed">Gerencie todas as suas vendas realizadas, status e parcelamentos de clientes.</p>
                    </button>

                    <button
                        onClick={() => navigateToModule('pgos')}
                        className="group flex flex-col items-center justify-center p-8 rounded-3xl bg-light-surface border border-brand-green/20 hover:border-brand-green transition-all hover:bg-brand-green/5 shadow-lg relative overflow-hidden active:scale-95 cursor-pointer"
                    >
                        <div className="absolute inset-0 bg-brand-green/5 opacity-0 group-hover:opacity-100 transition-opacity" />
                        <div className="w-16 h-16 rounded-2xl bg-brand-green/20 flex items-center justify-center mb-4 text-brand-green group-hover:scale-110 transition-transform">
                            <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" fill="currentColor" viewBox="0 0 256 256"><path d="M216,56H40A16,16,0,0,0,24,72V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V72A16,16,0,0,0,216,56Zm0,144H40V72H216V200ZM176,120a24,24,0,1,1-24-24A24,24,0,0,1,176,120Zm-16,0a8,8,0,1,0-8,8A8,8,0,0,0,160,120Zm-58.42,1.83a8,8,0,0,1,3.25,10.84C89,161.44,72,176,40,176a8,8,0,0,1,0-16c23.08,0,36.56-11,50.83-36.67A8,8,0,0,1,101.58,121.83Zm89.37,36.31c19.68-15.65,25.05-38.15,25.05-40.14a8,8,0,1,0-15.63-3.32c0,.13-3.79,16.51-19.37,28.88a8,8,0,1,0,10,14.58Z"></path></svg>
                        </div>
                        <h2 className="text-xl font-bold text-light-text mb-2">Pagamentos</h2>
                        <p className="text-xs text-light-muted text-center leading-relaxed">Centralize e acompanhe repasses aos fornecedores, cartões e Pix agrupados.</p>
                    </button>
                </div>
            </div>
        );
    }

    // --- MODULE VIEW (VENDAS OR PGOS) ---
    return (
        <div className="pb-24 space-y-4">
            {/* Context/Period Header */}
            <div className="bg-light-bg/95 backdrop-blur-sm pt-2 pb-2">
                <div className="flex items-center gap-2 mb-4">
                    <button 
                        onClick={() => setActiveModule('menu')}
                        className="py-1.5 px-3 rounded-xl bg-light-surface hover:bg-white/10 text-brand-orange flex items-center gap-2 font-semibold text-sm transition-all"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256"><path d="M224,128a8,8,0,0,1-8,8H59.31l58.35,58.34a8,8,0,0,1-11.32,11.32l-72-72a8,8,0,0,1,0-11.32l72-72a8,8,0,0,1,11.32,11.32L59.31,120H216A8,8,0,0,1,224,128Z"></path></svg>
                        Voltar
                    </button>
                    <h2 className="text-light-text font-bold text-lg flex-1 text-right">
                        {activeModule === 'vendas' ? 'Vendas' : 'Pagamentos'}
                    </h2>
                </div>
                
                {/* Modern Date Filters */}
                <div className="flex flex-col gap-3 mb-4">
                    {/* Months */}
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-hide">
                        <button
                            onClick={() => { setSelectedMonth('all'); setSelectedDay(''); }}
                            className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors border ${selectedMonth === 'all' ? 'bg-brand-orange/20 border-brand-orange text-brand-orange shadow-[0_0_10px_rgba(139,92,246,0.2)]' : 'bg-light-surface border-brand-brown/30 text-light-muted hover:border-brand-brown/30'}`}
                        >
                            Todos
                        </button>
                        {Array.from({length: 12}, (_, i) => String(i + 1)).map(m => (
                            <button
                                key={m}
                                onClick={() => { setSelectedMonth(m); setSelectedDay(''); }}
                                className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors border ${selectedMonth === m ? 'bg-brand-orange/20 border-brand-orange text-brand-orange shadow-[0_0_10px_rgba(139,92,246,0.2)]' : 'bg-light-surface border-brand-brown/30 text-light-muted hover:border-brand-brown/30'}`}
                            >
                                Mês {m.padStart(2, '0')}
                            </button>
                        ))}
                    </div>

                    {/* Days (only if month selected) */}
                    {selectedMonth !== 'all' && availableDays.length > 0 && (
                        <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-hide">
                            <span className="text-xs text-brand-orange font-medium whitespace-nowrap pl-1">Dias de 2026:</span>
                            <button
                                onClick={() => setSelectedDay('')}
                                className={`px-3 py-1 rounded-lg text-[10px] font-medium whitespace-nowrap transition-colors border ${!selectedDay ? 'bg-brand-orange/20 border-brand-orange text-brand-orange' : 'bg-light-surface border-brand-brown/30 text-light-muted hover:border-brand-brown/30'}`}
                            >
                                Todos
                            </button>
                            {availableDays.map(day => (
                                <button
                                    key={day}
                                    onClick={() => setSelectedDay(day)}
                                    className={`px-3 py-1 rounded-lg text-[10px] font-medium whitespace-nowrap transition-colors border ${selectedDay === day ? 'bg-brand-orange/20 border-brand-orange text-brand-orange' : 'bg-light-surface border-brand-brown/30 text-light-muted hover:border-brand-brown/30'}`}
                                >
                                    Dia {day}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <div className="flex justify-end mb-3">
                    <span className="text-xs text-light-muted">{filteredVendas.length} {activeModule === 'vendas' ? 'venda(s)' : 'pagamento(s)'}</span>
                </div>

                {/* Summary Cards */}
                <div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar snap-x mb-3">
                    {activeModule === 'vendas' ? (
                        <>
                            <GlassCard className="min-w-[130px] flex-shrink-0 snap-start bg-gradient-to-br from-brand-green/20 to-brand-green/5 border-brand-green/20">
                                <p className="text-[10px] text-light-muted mb-1">Total Vendas</p>
                                <p className="text-lg font-bold text-brand-green">{formatCurrency(totalVendas)}</p>
                            </GlassCard>
                            <GlassCard className="min-w-[130px] flex-shrink-0 snap-start bg-gradient-to-br from-brand-yellow/20 to-brand-yellow/5 border-brand-yellow/20">
                                <p className="text-[10px] text-light-muted mb-1">Total Custo</p>
                                <p className="text-lg font-bold text-brand-yellow">{formatCurrency(totalCusto)}</p>
                            </GlassCard>
                            <GlassCard className="min-w-[130px] flex-shrink-0 snap-start bg-gradient-to-br from-brand-orange/20 to-brand-orange/5 border-brand-orange/20">
                                <p className="text-[10px] text-light-muted mb-1">Lucro</p>
                                <p className="text-lg font-bold text-light-text">{formatCurrency(totalLucro)}</p>
                            </GlassCard>
                        </>
                    ) : (
                        <GlassCard className="flex-1 min-w-[130px] flex-shrink-0 snap-start bg-gradient-to-br from-brand-orange/20 to-brand-orange/5 border-brand-orange/20">
                            <p className="text-[10px] text-light-muted mb-1">Total de Pagamentos</p>
                            <p className="text-lg font-bold text-light-text">{formatCurrency(totalVendas)}</p>
                        </GlassCard>
                    )}
                </div>

                {/* Search + Actions */}
                <div className="flex items-center gap-2 mb-3">
                    <div className="relative flex-1">
                        <MagnifyingGlass className="absolute left-3 top-1/2 -translate-y-1/2 text-light-muted" size={18} />
                        <input
                            type="text"
                            placeholder="Buscar venda..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="input-field pl-10 py-2 text-sm"
                        />
                    </div>

                    {/* Action Buttons */}
                    <div className="flex gap-2">
                        {selectedSales.size > 0 && (
                            <>
                                <button
                                    onClick={handleSelectAll}
                                    title={allSelected ? 'Desmarcar Todas' : 'Selecionar Todas'}
                                    className={`p-2 rounded-xl transition-all active:scale-90 border ${allSelected
                                        ? 'bg-brand-orange text-white border-brand-orange shadow-lg shadow-brand-orange/20'
                                        : 'bg-light-surface text-brand-orange border-brand-orange/40 hover:bg-brand-orange/10'
                                        }`}
                                >
                                    <ListChecks size={20} weight="bold" />
                                </button>
                                <button onClick={handleDeleteSelected} className="p-2 rounded-xl bg-brand-yellow text-light-text shadow-lg shadow-brand-yellow/20 transition-all active:scale-90">
                                    <Trash size={20} weight="bold" />
                                </button>
                                <button onClick={handleCreatePGO} className="p-2 rounded-xl bg-brand-orange text-white shadow-lg shadow-brand-orange/20 transition-all active:scale-90">
                                    <CheckCircle size={20} weight="bold" />
                                </button>
                            </>
                        )}
                    </div>
                </div>

                {/* Filter Pills */}
                <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar">
                    {['all', 'Venda', 'PGO', 'PAGO', 'PENDENTE']
                        .filter(type => {
                            if (activeModule === 'vendas' && type === 'PGO') return false;
                            if (activeModule === 'pgos' && (type === 'Venda' || type === 'PAGO' || type === 'PENDENTE')) return false;
                            return true;
                        })
                        .map(type => (
                        <button
                            key={type}
                            onClick={() => setFilterType(type)}
                            className={`px-4 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all border ${filterType === type
                                ? 'bg-brand-orange/20 border-brand-orange text-brand-orange shadow-[0_0_10px_rgba(139,92,246,0.2)]'
                                : 'bg-light-surface border-brand-brown/30 text-light-muted'
                                }`}
                        >
                            {type === 'all' ? 'Todas' : type === 'PGO' ? 'Pagamentos' : type === 'Venda' ? 'Vendas' : type === 'PAGO' ? 'Pago' : 'Pendente'}
                        </button>
                    ))}
                </div>
            </div>

            {/* List */}
            <div className="space-y-3">
                {filteredVendas.map(sale => {
                    const isSelected = selectedSales.has(sale.id);
                    return (
                        <GlassCard
                            key={sale.id}
                            onClick={() => toggleSaleSelection(sale.id)}
                            className={`relative !p-4 border transition-all duration-300 transform ${isSelected
                                ? 'border-brand-orange bg-brand-orange/40 shadow-[0_20px_40px_rgba(139,92,246,0.5)] -translate-y-2 scale-[1.02] z-10 ring-2 ring-brand-orange/60'
                                : 'border-white/5 hover:border-brand-brown/20 opacity-70 scale-95 grayscale-[0.3]'}`}
                        >
                            {/* Header */}
                            <div className="flex justify-between items-start mb-2">
                                <div>
                                    <h3 
                                        className={`font-semibold text-dark-text inline-block ${sale.tipo !== 'PGO' ? 'cursor-pointer hover:text-brand-orange hover:underline transition-all' : ''}`}
                                        onClick={(e) => {
                                            if (sale.tipo !== 'PGO') {
                                                e.stopPropagation();
                                                const cleanSaleClient = (sale.cliente || '').trim().toLowerCase();
                                                const clientObj = clientes?.find(c => c.nome && c.nome.trim().toLowerCase() === cleanSaleClient);
                                                if (clientObj) {
                                                    setViewingClient(clientObj);
                                                } else {
                                                    setViewingClient({ nome: (sale.cliente || '').trim() });
                                                }
                                            }
                                        }}
                                        title={sale.tipo !== 'PGO' ? "Ver detalhes do cliente" : ""}
                                    >
                                        {sale.cliente}
                                    </h3>
                                    <div className="text-[10px] text-light-muted uppercase tracking-wider mt-0.5">
                                        {formatDateForDisplay(sale.dataPagamento || sale.data)} {sale.tipo !== 'PGO' && sale.marca ? `• ${sale.marca}` : ''}
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    {sale.tipo !== 'PGO' && (
                                        <button
                                            onClick={(e) => handleTogglePaymentStatus(sale, e)}
                                            title={`Marcar como ${sale.status === 'Pago' ? 'Pendente' : 'Pago'}`}
                                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${sale.status === 'Pago' ? 'border-brand-green text-brand-green bg-brand-green/10 hover:bg-brand-green/20' : 'border-brand-yellow text-brand-yellow bg-brand-yellow/10 hover:bg-brand-yellow/20'}`}>
                                            {sale.status === 'Pago' ? 'PAGO' : 'PENDENTE'}
                                        </button>
                                    )}
                                    <div className={`text-xs px-2 py-0.5 rounded-md border ${sale.tipo === 'PGO' ? 'border-brand-yellow text-brand-yellow' : 'border-brand-green text-brand-green'}`}>
                                        {sale.tipo === 'PGO' ? 'Pagamento' : (sale.tipo || 'Venda')}
                                    </div>
                                </div>
                            </div>

                            {/* Details */}
                            {sale.tipo !== 'PGO' && (
                                <div className="text-sm text-light-muted mb-3 line-clamp-1">
                                    {sale.produtoDesc || 'Produtos diversos...'}
                                </div>
                            )}

                            {/* Footer */}
                            <div className="flex justify-between items-center">
                                <span className="text-xl font-bold text-light-text">
                                    {sale.tipo === 'PGO'
                                        ? (() => {
                                            const linkedSales = vendas.filter(v => v.pgoId === sale.id);
                                            const aggCost = linkedSales.reduce((acc, v) => acc + parseCurrency(v.custo), 0);
                                            return aggCost > 0 ? formatCurrency(aggCost) : formatCurrency(sale.total);
                                        })()
                                        : formatCurrency(sale.total)}
                                </span>

                                <div className="flex gap-2" onClick={e => e.stopPropagation()}>
                                    {sale.tipo === 'PGO' && (
                                        <button
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setExpandedPgoId(prev => prev === sale.id ? null : sale.id);
                                            }}
                                            className="p-2 rounded-full bg-light-surface hover:bg-white/10 text-light-muted hover:text-light-text transition-colors flex items-center justify-center shadow-lg shadow-brand-brown/20"
                                            title={expandedPgoId === sale.id ? "Recolher itens" : "Expandir itens"}
                                        >
                                            {expandedPgoId === sale.id ? <CaretUp size={18} /> : <CaretDown size={18} />}
                                        </button>
                                    )}
                                    <button
                                        onClick={() => openEditSale(sale)}
                                        className="p-2 rounded-full bg-light-surface hover:bg-white/10 text-brand-orange transition-colors cursor-pointer"
                                        title="Editar Venda"
                                    >
                                        <PencilSimple size={18} />
                                    </button>
                                    <button
                                        onClick={() => {
                                            const cleanSaleClient = (sale.cliente || '').trim().toLowerCase();
                                            const clientObj = (clientes || []).find(c => c.nome && c.nome.trim().toLowerCase() === cleanSaleClient);
                                            const phone = clientObj ? (clientObj.whatsapp || clientObj.telefone || '').replace(/\D/g, '') : '';
                                            const msgText = generateBillingMessage({
                                                cliente: sale.cliente,
                                                total: sale.total,
                                                produtoDesc: sale.produtoDesc,
                                                marca: sale.marca
                                            });
                                            const msg = encodeURIComponent(msgText);
                                            const url = phone ? `https://wa.me/55${phone}?text=${msg}` : `https://wa.me/?text=${msg}`;
                                            window.open(url, '_blank');
                                        }}
                                        className="p-2 rounded-full bg-light-surface hover:bg-white/10 text-brand-green transition-colors cursor-pointer"
                                        title="Cobrar via WhatsApp"
                                    >
                                        <WhatsappLogo size={18} />
                                    </button>
                                    <button
                                        onClick={(e) => handleDelete(sale.id, e)}
                                        className="p-2 rounded-full bg-light-surface hover:bg-white/10 text-brand-yellow transition-colors cursor-pointer"
                                        title="Apagar Venda"
                                    >
                                        <Trash size={18} />
                                    </button>
                                </div>
                            </div>

                            {/* Expanded Linked Sales */}
                            {sale.tipo === 'PGO' && expandedPgoId === sale.id && (
                                <div className="mt-4 pt-3 border-t border-brand-brown/30" onClick={e => e.stopPropagation()}>
                                    <div className="flex justify-between items-center mb-3">
                                        <h4 className="text-xs font-bold text-light-muted uppercase tracking-wider">
                                            Vendas Vinculadas
                                        </h4>
                                        <span className="bg-light-surface px-2 py-0.5 rounded-full text-[10px] text-light-muted">
                                            {vendas.filter(v => v.pgoId === sale.id).length} itens
                                        </span>
                                    </div>
                                    {(() => {
                                        const linkedSales = vendas.filter(v => v.pgoId === sale.id);
                                        if (linkedSales.length === 0) return <p className="text-xs text-brand-yellow/70 bg-brand-yellow/10 p-2 rounded-lg italic">Nenhuma venda explícita encontrada para este pagamento.</p>;
                                        return (
                                            <ul className="space-y-2">
                                                {linkedSales.map(ls => (
                                                    <li key={ls.id} className="flex justify-between items-center bg-light-bg/40 p-2.5 rounded-lg border border-white/5 hover:border-brand-brown/20 transition-colors">
                                                        <div className="flex-1 min-w-0 mr-2">
                                                            <p className="text-xs font-semibold text-light-text truncate">{ls.cliente}</p>
                                                            <p className="text-[10px] text-light-muted truncate mt-0.5">
                                                                {ls.data && `${formatDateForDisplay(ls.data)} • `}
                                                                {ls.marca || 'Diversos'}
                                                            </p>
                                                        </div>
                                                        <div className="text-right flex-shrink-0">
                                                            <p className="text-xs font-bold text-brand-green">
                                                                {ls.custo ? formatCurrency(parseCurrency(ls.custo)) : formatCurrency(parseCurrency(ls.total))}
                                                            </p>
                                                            <p className="text-[9px] text-light-muted mt-0.5">Custo/Repasse</p>
                                                        </div>
                                                    </li>
                                                ))}
                                            </ul>
                                        );
                                    })()}
                                </div>
                            )}
                        </GlassCard>
                    );
                })}
                {filteredVendas.length === 0 && (
                    <div className="text-center py-10 text-light-muted">
                        Nenhuma venda encontrada.
                    </div>
                )}
            </div>

            {/* Modal de Edição de Venda */}
            <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={editingSale ? "Editar Venda" : "Nova Venda"}>
                <SalesForm
                    saleToEdit={editingSale}
                    onClose={() => setIsModalOpen(false)}
                />
            </Modal>
            
            {/* Client Detail Overlay */}
            {viewingClient && (
                <ClientDetail client={viewingClient} onClose={() => setViewingClient(null)} />
            )}
        </div>
    );
};

export default Sales;
