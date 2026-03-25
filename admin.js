// js/admin.js - Version corrigée
import { supabase, loginUser, getAgents, createAgent, updateAgentBlock, getAllTickets, cancelTicket, saveDrawing, getDrawings, getSystemAccounts, createSystemAccount, transferMoney, getBallLimits, saveBallLimit as saveBallLimitToDB, getBlockedNumbers, saveBlockedNumbers, getSettings, saveSettings as saveSettingsToDB, getUserPermissions, saveUserPermissions, getStats, getAgentTickets, getPaymentConfig, savePaymentConfig } from './supabase-client.js';

let currentAdmin = null;
let currentUserPermissions = [];

// ==================== INITIALISATION ====================

document.addEventListener('DOMContentLoaded', async () => {
    const storedAdmin = sessionStorage.getItem('adminUser');
    if (!storedAdmin) {
        window.location.href = 'adminlogin.html';
        return;
    }
    
    try {
        currentAdmin = JSON.parse(storedAdmin);
        
        // Vérifier que l'utilisateur existe toujours et est admin (sans mot de passe)
        const { data: user, error } = await supabase
            .from('agents')
            .select('*')
            .eq('id', currentAdmin.id)
            .maybeSingle();
        
        if (error || !user || !user.is_admin) {
            console.error('Session invalide:', error);
            sessionStorage.removeItem('adminUser');
            window.location.href = 'adminlogin.html';
            return;
        }
        
        // Mettre à jour les infos de l'admin si nécessaire
        currentAdmin = user;
        
        document.getElementById('adminInfo').innerHTML = `<i class="fas fa-user-shield"></i> ${currentAdmin.name || currentAdmin.username}`;
        
        updateDateTime();
        setInterval(updateDateTime, 1000);
        
        await loadDashboard();
        await loadUsersList();
        await loadAccountsList();
        await loadLimitsList();
        await loadBlockedNumbersList();
        await loadDrawingsHistory();
        await loadPOSList();
        await loadLogic();
        await loadCustomLogic();
        
    } catch (error) {
        console.error('Erreur chargement:', error);
        sessionStorage.removeItem('adminUser');
        window.location.href = 'adminlogin.html';
    }
});


function updateDateTime() {
    const now = new Date();
    const dateTimeStr = now.toLocaleDateString('fr-FR') + ' ' + now.toLocaleTimeString('fr-FR');
    const dateTimeElement = document.getElementById('currentDateTime');
    if (dateTimeElement) {
        dateTimeElement.innerHTML = `<i class="far fa-calendar-alt"></i> ${dateTimeStr}`;
    }
}

// ==================== FONCTIONS GLOBALES ====================

window.adminLogout = function() {
    sessionStorage.removeItem('adminUser');
    window.location.href = 'adminlogin.html';
};

window.showSection = function(section) {
    document.querySelectorAll('.section').forEach(s => s.style.display = 'none');
    const sectionElement = document.getElementById(`${section}Section`);
    if (sectionElement) sectionElement.style.display = 'block';
    
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
    if (window.event && window.event.target && window.event.target.classList && window.event.target.classList.contains('nav-btn')) {
        window.event.target.classList.add('active');
    }
    
    const titles = {
        dashboard: 'Tableau de bord',
        pointOfSale: 'Points de vente',
        users: 'Gestion des utilisateurs',
        blockUsers: 'Bloquer utilisateur',
        limits: 'Limites de boules',
        salesReport: 'Liste des ventes',
        accountTransactions: 'Transactions par compte',
        ticketsReport: 'Tickets',
        paymentControl: 'Contrôle paiement',
        commissionReport: 'Commissions',
        transfer: 'Transfert d\'argent',
        payTicket: 'Paiement ticket',
        globalTransactions: 'Transaction Global',
        accounts: 'Gestion des comptes',
        controlNumbers: 'Contrôler les numéros',
        saveDrawing: 'Enregistrer tirages',
        cancelTickets: 'Éliminer tickets',
        permissions: 'Gestion des accès',
        settings: 'Paramètres'
    };
    
    const titleElement = document.getElementById('sectionTitle');
    if (titleElement) titleElement.innerHTML = titles[section] || section;
    
    if (section === 'users') loadUsersList();
    if (section === 'limits') loadLimitsList();
    if (section === 'controlNumbers') loadBlockedNumbersList();
    if (section === 'accounts') loadAccountsList();
    if (section === 'saveDrawing') loadDrawingsHistory();
    if (section === 'pointOfSale') loadPOSList();
};

// ==================== 1. ENREGISTREMENT ====================

async function loadPOSList() {
    try {
        const agents = await getAgents();
        const container = document.getElementById('posList');
        if (!container) return;
        
        const zoneFilter = document.getElementById('posZone')?.value || '';
        const typeFilter = document.getElementById('userType')?.value || '';
        
        let filtered = agents;
        if (zoneFilter) {
            filtered = filtered.filter(a => a.zone === zoneFilter);
        }
        if (typeFilter) {
            filtered = filtered.filter(a => a.type === typeFilter);
        }
        
        container.innerHTML = `
            <table class="transaction-table">
                <thead>
                    <tr><th>Code</th><th>Nom</th><th>Zone</th><th>Type</th><th>Statut</th><th>Ventes</th><th>Commission</th><th>Actions</th></tr>
                </thead>
                <tbody>
                    ${filtered.map(a => `
                        <tr>
                            <td><strong>${a.agent_name || a.username}</strong></td>
                            <td>${a.name || '-'}</td>
                            <td>${a.zone || '-'}</td>
                            <td>${a.type === 'seller' ? 'Vendeur' : 'Caisse'}</td>
                            <td>${a.is_blocked ? '<span class="cancelled-badge">Bloqué</span>' : '<span class="winner-badge">Actif</span>'}</td>
                            <td>${(a.total_sales || 0).toLocaleString()} GDS</td>
                            <td>${(a.commission || 0).toLocaleString()} GDS</td>
                            <td><button class="btn-primary" style="padding: 5px 10px;" onclick="editSeller('${a.agent_name || a.username}')">Modifier</button></td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    } catch (error) {
        console.error('Erreur chargement POS:', error);
    }
}

async function createPOS() {
    const zone = document.getElementById('posZone')?.value;
    const userType = document.getElementById('userType')?.value;
    
    if (!zone) {
        alert('Veuillez sélectionner une zone');
        return;
    }
    
    let prefix = userType === 'seller' ? 'TB' : 'TC';
    let nextNumber = 1;
    
    try {
        const agents = await getAgents();
        const existingCodes = agents.map(a => a.agent_name || a.username);
        
        while (existingCodes.includes(`${prefix}${nextNumber.toString().padStart(2, '0')}`)) {
            nextNumber++;
        }
        
        const code = `${prefix}${nextNumber.toString().padStart(2, '0')}`;
        
        await createAgent({
            username: code,
            password: '1234',
            name: `Point de vente ${code}`,
            agent_name: code,
            zone: zone,
            type: userType,
            commission_rate: 0.05,
            is_admin: false,
            is_blocked: false,
            total_sales: 0,
            commission: 0,
            sale_limit: 0,
            pay_limit: 0
        });
        
        alert(`✅ Point de vente ${code} créé avec succès\nMot de passe par défaut: 1234`);
        await loadPOSList();
        await loadUsersList();
        
    } catch (error) {
        console.error('Erreur création POS:', error);
        alert('Erreur lors de la création du point de vente');
    }
}

window.createPOS = createPOS;

async function editSeller(sellerCode) {
    try {
        const agents = await getAgents();
        const seller = agents.find(a => a.agent_name === sellerCode || a.username === sellerCode);
        
        if (!seller) {
            alert('Vendeur non trouvé');
            return;
        }
        
        const newCommission = prompt('Nouveau pourcentage commission (%)', (seller.commission_rate * 100) || 5);
        const newSaleLimit = prompt('Nouvelle limite de vente (GDS)', seller.sale_limit || 0);
        const newPayLimit = prompt('Nouvelle limite de paiement (GDS)', seller.pay_limit || 0);
        
        if (newCommission !== null) {
            await supabase
                .from('agents')
                .update({
                    commission_rate: parseFloat(newCommission) / 100,
                    sale_limit: parseFloat(newSaleLimit) || 0,
                    pay_limit: parseFloat(newPayLimit) || 0
                })
                .eq('id', seller.id);
            
            alert(`✅ Vendeur ${sellerCode} modifié avec succès`);
            await loadPOSList();
            await loadUsersList();
        }
    } catch (error) {
        console.error('Erreur modification vendeur:', error);
        alert('Erreur lors de la modification');
    }
}

window.editSeller = editSeller;

async function createSeller() {
    const name = document.getElementById('sellerName')?.value;
    const code = document.getElementById('sellerCode')?.value;
    const zone = document.getElementById('sellerZone')?.value;
    const commissionRate = parseFloat(document.getElementById('sellerCommission')?.value) / 100;
    const saleLimit = parseFloat(document.getElementById('sellerLimit')?.value) || 0;
    const payLimit = parseFloat(document.getElementById('sellerPayLimit')?.value) || 0;
    
    if (!name || !code) {
        alert('Veuillez remplir tous les champs obligatoires');
        return;
    }
    
    try {
        await createAgent({
            username: code,
            password: '1234',
            name: name,
            agent_name: code,
            zone: zone,
            type: 'seller',
            commission_rate: commissionRate,
            is_admin: false,
            is_blocked: false,
            sale_limit: saleLimit,
            pay_limit: payLimit,
            total_sales: 0,
            commission: 0
        });
        
        alert(`✅ Vendeur ${code} créé avec succès`);
        document.getElementById('sellerName').value = '';
        document.getElementById('sellerCode').value = '';
        await loadUsersList();
        await loadPOSList();
    } catch (error) {
        console.error('Erreur création vendeur:', error);
        alert('Erreur lors de la création du vendeur');
    }
}

window.createSeller = createSeller;

function blockUser(block) {
    const userCode = document.getElementById('blockUserCode')?.value;
    if (!userCode) {
        alert('Entrez un code utilisateur');
        return;
    }
    toggleUserBlock(userCode);
}

window.blockUser = blockUser;

async function toggleUserBlock(userCode) {
    try {
        const agents = await getAgents();
        const agent = agents.find(a => a.agent_name === userCode || a.username === userCode);
        
        if (!agent) {
            alert('Utilisateur non trouvé');
            return;
        }
        
        const newBlockState = !agent.is_blocked;
        await updateAgentBlock(agent.id, newBlockState);
        
        alert(`Utilisateur ${userCode} ${newBlockState ? 'bloqué' : 'débloqué'} avec succès`);
        await loadUsersList();
        await loadPOSList();
        
        const resultDiv = document.getElementById('blockResult');
        if (resultDiv) {
            resultDiv.innerHTML = `<div class="alert-info">✅ Utilisateur ${newBlockState ? 'bloqué' : 'débloqué'}</div>`;
            setTimeout(() => resultDiv.innerHTML = '', 3000);
        }
    } catch (error) {
        console.error('Erreur blocage:', error);
        alert('Erreur lors du blocage/déblocage');
    }
}

window.toggleUserBlock = toggleUserBlock;

window.saveBallLimit = async function() {
    const drawing = document.getElementById('limitDrawing')?.value;
    const limitAmount = parseFloat(document.getElementById('ballLimit')?.value);
    
    if (!drawing || !limitAmount || limitAmount <= 0) {
        alert('Veuillez sélectionner un tirage et entrer une limite valide');
        return;
    }
    
    try {
        await saveBallLimitToDB(drawing, limitAmount);
        alert(`✅ Limite de ${limitAmount.toLocaleString()} GDS enregistrée pour ${drawing}`);
        document.getElementById('ballLimit').value = '';
        await loadLimitsList();
    } catch (error) {
        console.error('Erreur sauvegarde limite:', error);
        alert('Erreur lors de la sauvegarde de la limite');
    }
};

async function loadLimitsList() {
    try {
        const limits = await getBallLimits();
        const container = document.getElementById('limitsList');
        if (!container) return;
        
        container.innerHTML = limits.map(l => `
            <div class="ticket-item">
                <strong>${l.drawing_name}</strong><br>
                Limite: ${(l.limit_amount || 0).toLocaleString()} GDS
            </div>
        `).join('');
    } catch (error) {
        console.error('Erreur chargement limites:', error);
    }
}

async function loadUsersList() {
    try {
        const agents = await getAgents();
        const container = document.getElementById('usersList');
        if (!container) return;
        
        const filterUser = document.getElementById('filterUser')?.value.toLowerCase() || '';
        const filterZone = document.getElementById('filterUserZone')?.value;
        
        let filtered = agents;
        if (filterUser) {
            filtered = filtered.filter(a => 
                a.agent_name?.toLowerCase().includes(filterUser) || 
                a.username?.toLowerCase().includes(filterUser)
            );
        }
        if (filterZone) {
            filtered = filtered.filter(a => a.zone === filterZone);
        }
        
        container.innerHTML = `
            <table class="transaction-table">
                <thead>
                    <tr><th>Code</th><th>Nom</th><th>Zone</th><th>Statut</th><th>Ventes</th><th>Commission</th></tr>
                </thead>
                <tbody>
                    ${filtered.map(a => `
                        <tr>
                            <td>${a.agent_name || a.username}</td>
                            <td>${a.name || '-'}</td>
                            <td>${a.zone || '-'}</td>
                            <td>${a.is_blocked ? '<span class="cancelled-badge">Bloqué</span>' : '<span class="winner-badge">Actif</span>'}</td>
                            <td>${(a.total_sales || 0).toLocaleString()} GDS</td>
                            <td>${(a.commission || 0).toLocaleString()} GDS</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    } catch (error) {
        console.error('Erreur chargement utilisateurs:', error);
    }
}

// ==================== 2. RAPPORTS ====================

window.generateSalesReport = async function() {
    const date = document.getElementById('salesDate')?.value;
    const drawing = document.getElementById('salesDrawing')?.value;
    const zone = document.getElementById('salesZone')?.value;
    const view = document.getElementById('salesView')?.value;
    
    try {
        let tickets = await getAllTickets();
        
        if (date) {
            tickets = tickets.filter(t => new Date(t.date).toDateString() === new Date(date).toDateString());
        }
        if (drawing) {
            tickets = tickets.filter(t => t.drawing_name === drawing);
        }
        if (zone) {
            tickets = tickets.filter(t => t.zone === zone);
        }
        
        tickets = tickets.filter(t => !t.is_cancelled);
        
        const container = document.getElementById('salesReportResult');
        if (!container) return;
        
        if (tickets.length === 0) {
            container.innerHTML = '<p>Aucune vente trouvée</p>';
            return;
        }
        
        let reportHtml = '';
        
        if (view === 'detail') {
            const bySeller = {};
            tickets.forEach(t => {
                if (!bySeller[t.agent_name]) {
                    bySeller[t.agent_name] = { total: 0, count: 0, tickets: [] };
                }
                bySeller[t.agent_name].total += t.total_amount;
                bySeller[t.agent_name].count++;
                bySeller[t.agent_name].tickets.push(t);
            });
            
            reportHtml = `
                <h3>Rapport détaillé par vendeur</h3>
                ${Object.entries(bySeller).map(([seller, data]) => `
                    <div class="card" style="margin-top: 15px;">
                        <h4>👤 ${seller}</h4>
                        <p>Nombre de tickets: ${data.count}</p>
                        <p>Montant total: <strong style="color: var(--success);">${data.total.toLocaleString()} GDS</strong></p>
                        <details>
                            <summary>Détail des tickets</summary>
                            ${data.tickets.map(t => `
                                <div class="ticket-item" style="margin: 5px 0;">
                                    <strong>${t.id}</strong> - ${new Date(t.date).toLocaleString()}<br>
                                    ${t.drawing_name} - ${t.total_amount.toLocaleString()} GDS
                                </div>
                            `).join('')}
                        </details>
                    </div>
                `).join('')}
                <div class="stat-card" style="margin-top: 20px;">
                    <h3>Total général</h3>
                    <div class="stat-value">${tickets.reduce((sum, t) => sum + t.total_amount, 0).toLocaleString()} GDS</div>
                    <p>${tickets.length} tickets vendus</p>
                </div>
            `;
        } else if (view === 'zone') {
            const byZone = {};
            tickets.forEach(t => {
                if (!byZone[t.zone]) {
                    byZone[t.zone] = { total: 0, count: 0, sellers: {} };
                }
                byZone[t.zone].total += t.total_amount;
                byZone[t.zone].count++;
                if (!byZone[t.zone].sellers[t.agent_name]) {
                    byZone[t.zone].sellers[t.agent_name] = { total: 0, count: 0 };
                }
                byZone[t.zone].sellers[t.agent_name].total += t.total_amount;
                byZone[t.zone].sellers[t.agent_name].count++;
            });
            
            reportHtml = `
                <h3>Rapport par zone</h3>
                ${Object.entries(byZone).map(([zoneName, data]) => `
                    <div class="card" style="margin-top: 15px;">
                        <h4>📍 ${zoneName || 'Non défini'}</h4>
                        <p>Nombre de tickets: ${data.count}</p>
                        <p>Montant total: <strong style="color: var(--success);">${data.total.toLocaleString()} GDS</strong></p>
                        <details>
                            <summary>Détail par vendeur</summary>
                            ${Object.entries(data.sellers).map(([seller, sellerData]) => `
                                <div style="margin: 10px 0; padding: 8px; background: var(--light); border-radius: 8px;">
                                    <strong>${seller}</strong><br>
                                    Tickets: ${sellerData.count} | Montant: ${sellerData.total.toLocaleString()} GDS
                                </div>
                            `).join('')}
                        </details>
                    </div>
                `).join('')}
                <div class="stat-card" style="margin-top: 20px;">
                    <h3>Total général</h3>
                    <div class="stat-value">${tickets.reduce((sum, t) => sum + t.total_amount, 0).toLocaleString()} GDS</div>
                    <p>${tickets.length} tickets vendus</p>
                </div>
            `;
        } else {
            const total = tickets.reduce((sum, t) => sum + t.total_amount, 0);
            const byDrawing = {};
            tickets.forEach(t => {
                if (!byDrawing[t.drawing_name]) {
                    byDrawing[t.drawing_name] = { total: 0, count: 0 };
                }
                byDrawing[t.drawing_name].total += t.total_amount;
                byDrawing[t.drawing_name].count++;
            });
            
            reportHtml = `
                <div class="stats-grid">
                    <div class="stat-card">
                        <h3>💰 Total des ventes</h3>
                        <div class="stat-value">${total.toLocaleString()} GDS</div>
                        <p>${tickets.length} tickets vendus</p>
                    </div>
                    <div class="stat-card" style="background: linear-gradient(135deg, #f59e0b, #d97706);">
                        <h3>📊 Moyenne par ticket</h3>
                        <div class="stat-value">${(total / tickets.length).toFixed(0).toLocaleString()} GDS</div>
                    </div>
                </div>
                <div class="card">
                    <h3>Par tirage</h3>
                    <table class="transaction-table">
                        <thead><tr><th>Tirage</th><th>Nombre tickets</th><th>Montant</th></tr></thead>
                        <tbody>
                            ${Object.entries(byDrawing).map(([drawingName, data]) => `
                                <tr>
                                    <td>${drawingName}</td>
                                    <td>${data.count}</td>
                                    <td class="balance-positive">${data.total.toLocaleString()} GDS</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        }
        
        container.innerHTML = reportHtml;
        
    } catch (error) {
        console.error('Erreur rapport ventes:', error);
        alert('Erreur lors de la génération du rapport');
    }
};

window.showAccountTransactions = async function() {
    const accountCode = document.getElementById('accountCode')?.value;
    const startDate = document.getElementById('transStartDate')?.value;
    const endDate = document.getElementById('transEndDate')?.value;
    
    if (!accountCode) {
        alert('Entrez un code compte');
        return;
    }
    
    try {
        let query = supabase
            .from('transactions')
            .select('*')
            .or(`source_account.eq.${accountCode},dest_account.eq.${accountCode}`)
            .order('date', { ascending: true });
        
        if (startDate) {
            query = query.gte('date', startDate);
        }
        if (endDate) {
            query = query.lte('date', endDate);
        }
        
        const { data: transactions, error } = await query;
        
        if (error) throw error;
        
        const container = document.getElementById('accountTransactionsResult');
        if (!container) return;
        
        if (!transactions || transactions.length === 0) {
            container.innerHTML = '<p>Aucune transaction trouvée</p>';
            return;
        }
        
        let balance = 0;
        const transactionsWithBalance = transactions.map(t => {
            let amount = t.amount || 0;
            if (t.source_account === accountCode) {
                balance -= amount;
                return { ...t, type: 'Débit', displayAmount: -amount, balance: balance, description: t.reason || 'Retrait' };
            } else {
                balance += amount;
                return { ...t, type: 'Crédit', displayAmount: amount, balance: balance, description: t.reason || 'Dépôt' };
            }
        });
        
        container.innerHTML = `
            <table class="transaction-table">
                <thead>
                    <tr><th>Date</th><th>Type</th><th>Description</th><th>Montant</th><th>Solde après</th></tr>
                </thead>
                <tbody>
                    ${transactionsWithBalance.map(t => `
                        <tr>
                            <td>${new Date(t.date).toLocaleString()}</td>
                            <td><span class="${t.type === 'Crédit' ? 'winner-badge' : 'cancelled-badge'}">${t.type}</span></td>
                            <td>${t.description}</td>
                            <td class="${t.type === 'Crédit' ? 'balance-positive' : 'balance-negative'}">${Math.abs(t.displayAmount).toLocaleString()} GDS</td>
                            <td><strong>${t.balance.toLocaleString()} GDS</strong></td>
                        </tr>
                    `).join('')}
                </tbody>
                <tfoot>
                    <tr style="background: var(--light); font-weight: bold;">
                        <td colspan="4">Solde final</td>
                        <td>${balance.toLocaleString()} GDS</td>
                    </tr>
                </tfoot>
            </table>
        `;
        
    } catch (error) {
        console.error('Erreur affichage transactions:', error);
        alert('Erreur lors de l\'affichage des transactions');
    }
};

window.filterTickets = async function() {
    const date = document.getElementById('ticketDate')?.value;
    const status = document.getElementById('ticketStatus')?.value;
    
    try {
        let tickets = await getAllTickets();
        
        if (date) {
            tickets = tickets.filter(t => new Date(t.date).toDateString() === new Date(date).toDateString());
        }
        
        if (status === 'paid') {
            tickets = tickets.filter(t => t.paid === true);
        } else if (status === 'cancelled') {
            tickets = tickets.filter(t => t.is_cancelled === true);
        } else if (status === 'pending') {
            tickets = tickets.filter(t => t.is_winner && !t.paid);
        } else if (status === 'expired') {
            const threeMonthsAgo = new Date();
            threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
            tickets = tickets.filter(t => new Date(t.date) < threeMonthsAgo && t.is_winner && !t.paid);
        }
        
        const container = document.getElementById('ticketsListResult');
        if (!container) return;
        
        if (tickets.length === 0) {
            container.innerHTML = '<p>Aucun ticket trouvé</p>';
            return;
        }
        
        container.innerHTML = tickets.map(t => `
            <div class="ticket-item ${t.is_cancelled ? 'cancelled' : (t.is_winner ? 'winner' : '')}">
                <strong>${t.id}</strong><br>
                Agent: ${t.agent_name}<br>
                Montant: ${(t.total_amount || 0).toLocaleString()} GDS<br>
                ${t.is_winner ? `Gain: ${(t.win_amount || 0).toLocaleString()} GDS<br>` : ''}
                Date: ${new Date(t.date).toLocaleString()}<br>
                Statut: ${t.is_cancelled ? 'Annulé' : (t.is_winner ? (t.paid ? 'Payé' : 'En attente') : 'Normal')}
            </div>
        `).join('');
        
    } catch (error) {
        console.error('Erreur filtrage tickets:', error);
        alert('Erreur lors du filtrage');
    }
};

window.generateCommissions = async function() {
    try {
        const agents = await getAgents();
        const sellers = agents.filter(a => a.type === 'seller' && !a.is_blocked);
        
        let commissionHtml = '<h4>Commissions à payer</h4><table class="transaction-table"><thead><tr><th>Agent</th><th>Ventes</th><th>Taux</th><th>Commission</th></tr></thead><tbody>';
        
        sellers.forEach(agent => {
            const commission = agent.commission || 0;
            commissionHtml += `
                <tr>
                    <td>${agent.agent_name} (${agent.name})</td>
                    <td>${(agent.total_sales || 0).toLocaleString()} GDS</td>
                    <td>${((agent.commission_rate || 0.05) * 100).toFixed(1)}%</td>
                    <td class="balance-positive">${commission.toLocaleString()} GDS</td>
                </tr>
            `;
        });
        
        commissionHtml += '</tbody></table>';
        
        const commissionResult = document.getElementById('commissionResult');
        if (commissionResult) {
            commissionResult.innerHTML = commissionHtml;
        }
    } catch (error) {
        console.error('Erreur génération commissions:', error);
        alert('Erreur lors de la génération des commissions');
    }
};

// ==================== 3. COMPTABILITÉ ====================

window.previewTransfer = async function() {
    const source = document.getElementById('sourceAccount')?.value;
    const dest = document.getElementById('destAccount')?.value;
    const amount = parseFloat(document.getElementById('transferAmount')?.value);
    const reason = document.getElementById('transferReason')?.value;
    
    if (!source || !dest || !amount) {
        alert('Remplissez tous les champs');
        return;
    }
    
    try {
        const accounts = await getSystemAccounts();
        let sourceAcc = accounts.find(a => a.code === source);
        let destAcc = accounts.find(a => a.code === dest);
        
        if (!sourceAcc) {
            const agents = await getAgents();
            const agent = agents.find(a => a.agent_name === source || a.username === source);
            if (agent) {
                sourceAcc = { code: agent.agent_name, name: agent.name, balance: agent.total_sales || 0, currency: 'GDS' };
            }
        }
        
        if (!destAcc) {
            const agents = await getAgents();
            const agent = agents.find(a => a.agent_name === dest || a.username === dest);
            if (agent) {
                destAcc = { code: agent.agent_name, name: agent.name, balance: agent.total_sales || 0, currency: 'GDS' };
            }
        }
        
        if (!sourceAcc || !destAcc) {
            alert('Compte source ou destination non trouvé');
            return;
        }
        
        if (sourceAcc.balance < amount) {
            alert(`Solde insuffisant sur le compte ${source}. Solde actuel: ${sourceAcc.balance.toLocaleString()} GDS`);
            return;
        }
        
        const previewDiv = document.getElementById('transferPreview');
        if (previewDiv) {
            previewDiv.innerHTML = `
                <div class="alert-info">
                    <strong>Aperçu du transfert:</strong><br>
                    <i class="fas fa-arrow-right"></i> De: <strong>${sourceAcc.code}</strong> - ${sourceAcc.name}<br>
                    Solde actuel: ${sourceAcc.balance.toLocaleString()} GDS<br>
                    <i class="fas fa-arrow-left"></i> Vers: <strong>${destAcc.code}</strong> - ${destAcc.name}<br>
                    Solde actuel: ${destAcc.balance.toLocaleString()} GDS<br>
                    <hr>
                    Montant: <strong style="color: var(--primary);">${amount.toLocaleString()} GDS</strong><br>
                    <span style="color: var(--danger);">➜ Nouveau solde source: ${(sourceAcc.balance - amount).toLocaleString()} GDS</span><br>
                    <span style="color: var(--success);">➜ Nouveau solde destination: ${(destAcc.balance + amount).toLocaleString()} GDS</span><br>
                    Raison: ${reason || 'Non spécifiée'}
                </div>
            `;
        }
        
        const sourceBalanceField = document.getElementById('sourceBalance');
        const destBalanceField = document.getElementById('destBalance');
        if (sourceBalanceField) sourceBalanceField.value = sourceAcc.balance.toLocaleString() + ' GDS';
        if (destBalanceField) destBalanceField.value = destAcc.balance.toLocaleString() + ' GDS';
        
    } catch (error) {
        console.error('Erreur prévisualisation:', error);
        alert('Erreur lors de la prévisualisation');
    }
};

window.validateTransfer = async function() {
    const source = document.getElementById('sourceAccount')?.value;
    const dest = document.getElementById('destAccount')?.value;
    const amount = parseFloat(document.getElementById('transferAmount')?.value);
    const reason = document.getElementById('transferReason')?.value;
    const usdRate = parseFloat(document.getElementById('usdRate')?.value) || 150;
    
    if (!source || !dest || !amount) {
        alert('Remplissez tous les champs');
        return;
    }
    
    if (confirm(`Confirmer le transfert de ${amount.toLocaleString()} GDS de ${source} vers ${dest} ?`)) {
        try {
            const accounts = await getSystemAccounts();
            const agents = await getAgents();
            
            const isSystemSource = accounts.some(a => a.code === source);
            const isSystemDest = accounts.some(a => a.code === dest);
            
            const sourceAgent = agents.find(a => a.agent_name === source || a.username === source);
            const destAgent = agents.find(a => a.agent_name === dest || a.username === dest);
            
            if (isSystemSource && isSystemDest) {
                await transferMoney(source, dest, amount, reason);
            } else if (sourceAgent && isSystemDest) {
                await supabase
                    .from('agents')
                    .update({ total_sales: (sourceAgent.total_sales || 0) - amount })
                    .eq('id', sourceAgent.id);
                
                const destAccount = accounts.find(a => a.code === dest);
                await supabase
                    .from('system_accounts')
                    .update({ balance: (destAccount.balance || 0) + amount })
                    .eq('code', dest);
                
                await supabase.from('transactions').insert([{
                    source_account: source, dest_account: dest, amount: amount,
                    reason: reason, date: new Date().toISOString(), type: 'transfer'
                }]);
            } else if (isSystemSource && destAgent) {
                await supabase
                    .from('agents')
                    .update({ total_sales: (destAgent.total_sales || 0) + amount })
                    .eq('id', destAgent.id);
                
                const sourceAccount = accounts.find(a => a.code === source);
                await supabase
                    .from('system_accounts')
                    .update({ balance: (sourceAccount.balance || 0) - amount })
                    .eq('code', source);
                
                await supabase.from('transactions').insert([{
                    source_account: source, dest_account: dest, amount: amount,
                    reason: reason, date: new Date().toISOString(), type: 'transfer'
                }]);
            }
            
            const receipt = `
═══════════════════════════════════
        REÇU DE TRANSFERT
═══════════════════════════════════
Date: ${new Date().toLocaleString()}
De: ${source}
Vers: ${dest}
Montant: ${amount.toLocaleString()} GDS
Taux USD: ${usdRate} GDS/USD
Montant USD: ${(amount / usdRate).toFixed(2)} USD
Raison: ${reason || 'Transfert'}
═══════════════════════════════════
            `;
            
            alert(`✅ Transfert effectué avec succès\n\n${receipt}`);
            
            document.getElementById('sourceAccount').value = '';
            document.getElementById('destAccount').value = '';
            document.getElementById('transferAmount').value = '';
            document.getElementById('transferReason').value = '';
            
            const previewDiv = document.getElementById('transferPreview');
            if (previewDiv) previewDiv.innerHTML = '';
            
            await loadAccountsList();
            await loadUsersList();
            
        } catch (error) {
            console.error('Erreur transfert:', error);
            alert('Erreur lors du transfert: ' + error.message);
        }
    }
};

window.validateTicketPayment = async function() {
    const ticketNumber = document.getElementById('payTicketNumber')?.value;
    if (!ticketNumber) {
        alert('Entrez un numéro de ticket');
        return;
    }
    
    try {
        const { data: ticket, error } = await supabase
            .from('tickets')
            .select('*')
            .eq('id', ticketNumber)
            .single();
        
        if (error || !ticket) {
            alert('Ticket non trouvé');
            return;
        }
        
        if (ticket.is_cancelled) {
            alert('Ce ticket est annulé');
            return;
        }
        
        if (!ticket.is_winner) {
            alert('Ce ticket n\'est pas gagnant');
            return;
        }
        
        if (ticket.paid) {
            alert('Ce ticket a déjà été payé');
            return;
        }
        
        if (ticket.agent_id) {
            const { data: agent } = await supabase
                .from('agents')
                .select('pay_limit')
                .eq('id', ticket.agent_id)
                .single();
            
            if (agent && agent.pay_limit > 0 && ticket.win_amount > agent.pay_limit) {
                alert(`⚠️ Montant dépasse la limite de paiement du vendeur (${agent.pay_limit.toLocaleString()} GDS)`);
                return;
            }
        }
        
        const ticketInfoDiv = document.getElementById('ticketInfo');
        if (ticketInfoDiv) {
            ticketInfoDiv.innerHTML = `
                <div class="alert-info">
                    <h4>🎫 Ticket gagnant</h4>
                    <p><strong>Numéro:</strong> ${ticket.id}</p>
                    <p><strong>Montant à payer:</strong> <span style="font-size: 24px; color: var(--success);">${(ticket.win_amount || 0).toLocaleString()} GDS</span></p>
                    <p><strong>Agent:</strong> ${ticket.agent_name}</p>
                    <p><strong>Date tirage:</strong> ${new Date(ticket.date).toLocaleString()}</p>
                </div>
            `;
        }
        
        const confirmPay = confirm(`Confirmer le paiement de ${(ticket.win_amount || 0).toLocaleString()} GDS ?`);
        
        if (confirmPay) {
            const { data: ca01 } = await supabase
                .from('system_accounts')
                .select('balance')
                .eq('code', 'CA01')
                .single();
            
            if (ca01 && ca01.balance < ticket.win_amount) {
                alert(`⚠️ Solde insuffisant sur CA01: ${ca01.balance.toLocaleString()} GDS`);
                return;
            }
            
            await supabase
                .from('system_accounts')
                .update({ balance: (ca01.balance - ticket.win_amount) })
                .eq('code', 'CA01');
            
            await supabase
                .from('tickets')
                .update({ paid: true, paid_date: new Date().toISOString() })
                .eq('id', ticket.id);
            
            await supabase.from('transactions').insert([{
                source_account: 'CA01', dest_account: ticket.agent_name,
                amount: ticket.win_amount, reason: `Paiement ticket ${ticket.id}`,
                date: new Date().toISOString(), type: 'payout'
            }]);
            
            alert(`✅ Paiement de ${ticket.win_amount.toLocaleString()} GDS enregistré`);
            
            document.getElementById('payTicketNumber').value = '';
            if (ticketInfoDiv) ticketInfoDiv.innerHTML = '';
            await loadDashboard();
            await loadAccountsList();
        }
        
    } catch (error) {
        console.error('Erreur paiement ticket:', error);
        alert('Erreur lors du paiement: ' + error.message);
    }
};

window.executeGlobalTransaction = async function() {
    const transType = document.getElementById('globalTransType')?.value;
    const account = document.getElementById('globalAccount')?.value;
    const amount = parseFloat(document.getElementById('globalAmount')?.value);
    const reason = document.getElementById('globalReason')?.value;
    const usdRate = parseFloat(document.getElementById('globalUsdRate')?.value) || 150;
    
    if (!amount || amount <= 0) {
        alert('Entrez un montant valide');
        return;
    }
    
    try {
        const accounts = await getSystemAccounts();
        const targetAccount = accounts.find(a => a.code === account);
        
        if (!targetAccount) {
            alert('Compte non trouvé');
            return;
        }
        
        let newBalance = targetAccount.balance;
        let operation = '';
        let amountInGDS = amount;
        
        if (targetAccount.currency === 'USD' && transType !== 'transfer') {
            amountInGDS = amount * usdRate;
            operation = transType === 'deposit' ? `Dépôt USD (${amount} USD)` : `Retrait USD (${amount} USD)`;
        } else {
            operation = transType === 'deposit' ? 'Dépôt' : 'Retrait';
        }
        
        if (transType === 'deposit') {
            newBalance += amountInGDS;
        } else if (transType === 'withdraw') {
            if (targetAccount.balance < amountInGDS) {
                alert(`Solde insuffisant. Solde: ${targetAccount.balance.toLocaleString()} ${targetAccount.currency || 'GDS'}`);
                return;
            }
            newBalance -= amountInGDS;
        } else if (transType === 'transfer') {
            const destAccount = document.getElementById('globalDestAccount')?.value;
            if (!destAccount) {
                alert('Compte destination requis');
                return;
            }
            const destTarget = accounts.find(a => a.code === destAccount);
            if (!destTarget) {
                alert('Compte destination non trouvé');
                return;
            }
            
            if (targetAccount.balance < amountInGDS) {
                alert(`Solde insuffisant sur ${account}`);
                return;
            }
            
            await supabase
                .from('system_accounts')
                .update({ balance: targetAccount.balance - amountInGDS })
                .eq('code', account);
            
            await supabase
                .from('system_accounts')
                .update({ balance: destTarget.balance + amountInGDS })
                .eq('code', destAccount);
            
            await supabase.from('transactions').insert([{
                source_account: account, dest_account: destAccount,
                amount: amountInGDS, reason: reason, date: new Date().toISOString(), type: 'transfer'
            }]);
            
            alert(`✅ Transfert de ${amountInGDS.toLocaleString()} GDS effectué`);
            await loadAccountsList();
            return;
        }
        
        await supabase
            .from('system_accounts')
            .update({ balance: newBalance })
            .eq('code', account);
        
        await supabase.from('transactions').insert([{
            account: account, type: transType, amount: amountInGDS,
            reason: reason, date: new Date().toISOString(), balance_after: newBalance
        }]);
        
        alert(`✅ ${operation} de ${amountInGDS.toLocaleString()} GDS effectué`);
        
        document.getElementById('globalAmount').value = '';
        document.getElementById('globalReason').value = '';
        await loadAccountsList();
        
    } catch (error) {
        console.error('Erreur transaction globale:', error);
        alert('Erreur lors de la transaction');
    }
};

window.createAccount = async function() {
    const code = document.getElementById('newAccountCode')?.value;
    const name = document.getElementById('newAccountName')?.value;
    const currency = document.getElementById('newAccountCurrency')?.value;
    
    if (!code || !name) {
        alert('Code et nom du compte requis');
        return;
    }
    
    try {
        await createSystemAccount({
            code: code, name: name, currency: currency, balance: 0
        });
        
        alert(`✅ Compte ${code} créé avec succès`);
        document.getElementById('newAccountCode').value = '';
        document.getElementById('newAccountName').value = '';
        await loadAccountsList();
    } catch (error) {
        console.error('Erreur création compte:', error);
        alert('Erreur lors de la création du compte');
    }
};

async function loadAccountsList() {
    try {
        const accounts = await getSystemAccounts();
        const container = document.getElementById('accountsList');
        const balancesContainer = document.getElementById('accountsBalances');
        
        if (container) {
            container.innerHTML = accounts.map(a => `
                <div class="ticket-item">
                    <strong>${a.code}</strong> - ${a.name}<br>
                    Solde: ${(a.balance || 0).toLocaleString()} ${a.currency || 'GDS'}
                </div>
            `).join('');
        }
        
        if (balancesContainer) {
            balancesContainer.innerHTML = accounts.map(a => `
                <div class="stat-card" style="margin-bottom: 10px;">
                    <h3>${a.code} - ${a.name}</h3>
                    <div class="stat-value">${(a.balance || 0).toLocaleString()} ${a.currency || 'GDS'}</div>
                </div>
            `).join('');
        }
    } catch (error) {
        console.error('Erreur chargement comptes:', error);
    }
}

// ==================== 4. OPÉRATIONS JOURNALIÈRES ====================

async function loadBlockedNumbersList() {
    try {
        const drawing = document.getElementById('controlDrawing')?.value;
        if (!drawing) return;
        
        const numbers = await getBlockedNumbers(drawing);
        const container = document.getElementById('blockedNumbersList');
        if (!container) return;
        
        container.innerHTML = numbers.length ? `
            <div class="alert-warning">
                <strong>Numéros bloqués pour ${drawing}:</strong><br>
                ${numbers.join(', ')}
            </div>
        ` : '<p>Aucun numéro bloqué</p>';
    } catch (error) {
        console.error('Erreur chargement numéros bloqués:', error);
    }
}

window.saveBlockedNumbers = async function() {
    const drawing = document.getElementById('controlDrawing')?.value;
    const numberType = document.getElementById('numberType')?.value;
    const numbersInput = document.getElementById('blockedNumbers')?.value;
    
    if (!drawing || !numbersInput) {
        alert('Sélectionnez un tirage et entrez des numéros');
        return;
    }
    
    const numbers = numbersInput.split(',').map(n => n.trim());
    
    try {
        await saveBlockedNumbers(drawing, numberType, numbers);
        alert(`✅ ${numbers.length} numéro(s) bloqué(s) pour ${drawing}`);
        document.getElementById('blockedNumbers').value = '';
        await loadBlockedNumbersList();
    } catch (error) {
        console.error('Erreur blocage numéros:', error);
        alert('Erreur lors du blocage');
    }
};

window.resetBlockedNumbers = async function() {
    const drawing = document.getElementById('controlDrawing')?.value;
    if (!drawing) return;
    
    if (confirm(`Réinitialiser tous les numéros bloqués pour ${drawing} ?`)) {
        try {
            await saveBlockedNumbers(drawing, 'all', []);
            alert('✅ Numéros réinitialisés');
            await loadBlockedNumbersList();
        } catch (error) {
            console.error('Erreur réinitialisation:', error);
            alert('Erreur lors de la réinitialisation');
        }
    }
};

window.saveDrawing = async function() {
    const drawingName = document.getElementById('drawingSelect')?.value;
    const number1 = document.getElementById('drawingNumber1')?.value;
    const number2 = document.getElementById('drawingNumber2')?.value;
    const messageDiv = document.getElementById('drawingMessage');
    
    if (!drawingName || !number1 || !number2) {
        alert('Veuillez remplir tous les champs');
        return;
    }
    
    if (number1 !== number2) {
        alert('Les numéros ne correspondent pas');
        return;
    }
    
    try {
        const drawingData = {
            drawing_name: drawingName,
            number: number1,
            date: new Date().toISOString(),
            recorded_by: currentAdmin?.username || 'admin'
        };
        
        await saveDrawing(drawingData);
        
        if (messageDiv) {
            messageDiv.innerHTML = '<div class="alert-info">✅ Tirage enregistré avec succès</div>';
            setTimeout(() => messageDiv.innerHTML = '', 3000);
        }
        
        document.getElementById('drawingNumber1').value = '';
        document.getElementById('drawingNumber2').value = '';
        await loadDrawingsHistory();
        await calculateWinners(drawingName, number1);
        
    } catch (error) {
        console.error('Erreur sauvegarde tirage:', error);
        if (messageDiv) {
            messageDiv.innerHTML = '<div class="alert-warning">❌ Erreur lors de l\'enregistrement</div>';
        }
    }
};

// Remplacer la fonction calculateWinners dans admin.js
async function calculateWinners(drawingName, winningNumber) {
    try {
        const tickets = await getAllTickets();
        const drawingTickets = tickets.filter(t => t.drawing_name === drawingName && !t.is_cancelled && !t.is_winner);
        
        let winnersCount = 0;
        let totalPayout = 0;
        
        // Décomposer le numéro gagnant
        const parts = winningNumber.split('-');
        const abc = parts[0];  // 3 chiffres
        const de = parts[1];    // 2 chiffres
        const fg = parts[2];    // 2 chiffres
        const bc = abc.slice(1, 3);  // 2 chiffres du milieu
        
        for (const ticket of drawingTickets) {
            let items = [];
            try {
                items = typeof ticket.items === 'string' ? JSON.parse(ticket.items) : ticket.items;
            } catch(e) { continue; }
            
            let winAmount = 0;
            let winDetails = [];
            
            for (const item of items) {
                const itemNumber = item.number;
                const itemAmount = item.amount;
                const ticketType = item.ticketType;
                
                // Borlette (Boul) - 2 chiffres
                if (ticketType === 'borlette') {
                    if (itemNumber === bc) {
                        winAmount += itemAmount * 60;
                        winDetails.push({ type: 'Borlette bc', number: itemNumber, multiplier: 60, win: itemAmount * 60 });
                    }
                    if (itemNumber === de) {
                        winAmount += itemAmount * 20;
                        winDetails.push({ type: 'Borlette de', number: itemNumber, multiplier: 20, win: itemAmount * 20 });
                    }
                    if (itemNumber === fg) {
                        winAmount += itemAmount * 10;
                        winDetails.push({ type: 'Borlette fg', number: itemNumber, multiplier: 10, win: itemAmount * 10 });
                    }
                }
                // Mariage - 4 chiffres
                else if (ticketType === 'mariage') {
                    if (itemNumber === bc + de || itemNumber === de + bc) {
                        winAmount += itemAmount * 1000;
                        winDetails.push({ type: 'Mariage', number: itemNumber, multiplier: 1000, win: itemAmount * 1000 });
                    }
                }
                // Lotto 3 - 3 chiffres
                else if (ticketType === 'lotto3') {
                    if (itemNumber === abc) {
                        winAmount += itemAmount * 600;
                        winDetails.push({ type: 'Lotto 3', number: itemNumber, multiplier: 600, win: itemAmount * 600 });
                    }
                }
                // Lotto 4 - 4 chiffres
                else if (ticketType === 'lotto4') {
                    if (itemNumber === de + fg) {
                        winAmount += itemAmount * 6000;
                        winDetails.push({ type: 'Lotto 4 Principal', number: itemNumber, multiplier: 6000, win: itemAmount * 6000 });
                    }
                }
                // Lotto 5 - 5 chiffres
                else if (ticketType === 'lotto5') {
                    if (itemNumber === abc + de) {
                        winAmount += itemAmount * 25000;
                        winDetails.push({ type: 'Lotto 5 Principal', number: itemNumber, multiplier: 25000, win: itemAmount * 25000 });
                    }
                }
            }
            
            if (winAmount > 0) {
                await supabase
                    .from('tickets')
                    .update({ is_winner: true, win_amount: winAmount, win_details: winDetails, paid: false })
                    .eq('id', ticket.id);
                winnersCount++;
                totalPayout += winAmount;
            }
        }
        
        if (winnersCount > 0) {
            const messageDiv = document.getElementById('drawingMessage');
            if (messageDiv) {
                messageDiv.innerHTML = `<div class="alert-success">🎉 ${winnersCount} ticket(s) gagnant(s) détecté(s) ! Total à payer: ${totalPayout.toLocaleString()} GDS</div>`;
                setTimeout(() => messageDiv.innerHTML = '', 5000);
            }
        } else {
            const messageDiv = document.getElementById('drawingMessage');
            if (messageDiv) {
                messageDiv.innerHTML = '<div class="alert-info">✅ Tirage enregistré. Aucun gagnant pour ce tirage.</div>';
                setTimeout(() => messageDiv.innerHTML = '', 3000);
            }
        }
        
    } catch (error) {
        console.error('Erreur calcul des gagnants:', error);
    }
}

async function loadDrawingsHistory() {
    try {
        const drawings = await getDrawings();
        const date = document.getElementById('drawingHistoryDate')?.value;
        
        let filtered = drawings;
        if (date) {
            filtered = drawings.filter(d => new Date(d.date).toDateString() === new Date(date).toDateString());
        }
        
        const container = document.getElementById('drawingsHistory');
        if (!container) return;
        
        container.innerHTML = filtered.map(d => `
            <div class="ticket-item ${d.is_winner ? 'winner' : ''}">
                <strong>${d.drawing_name}</strong><br>
                Numéro: ${d.number}<br>
                Date: ${new Date(d.date).toLocaleString()}
            </div>
        `).join('');
    } catch (error) {
        console.error('Erreur chargement historique:', error);
    }
}

window.getCancellableTickets = async function() {
    const sellerCode = document.getElementById('cancelSellerCode')?.value;
    if (!sellerCode) {
        alert('Entrez un code vendeur');
        return;
    }
    
    try {
        const agents = await getAgents();
        const seller = agents.find(a => a.agent_name === sellerCode);
        if (!seller) {
            alert('Vendeur non trouvé');
            return;
        }
        
        const tickets = await getAgentTickets(seller.id);
        const cancellable = tickets.filter(t => !t.is_cancelled);
        
        const container = document.getElementById('cancellableTicketsList');
        if (!container) return;
        
        if (cancellable.length === 0) {
            container.innerHTML = '<p>Aucun ticket annulable</p>';
            return;
        }
        
        container.innerHTML = cancellable.map(t => `
            <div class="cancellable-ticket" style="display: flex; justify-content: space-between; align-items: center; padding: 10px; border: 1px solid #ddd; margin: 5px 0; border-radius: 8px;">
                <div>
                    <strong>${t.id}</strong><br>
                    Montant: ${(t.total_amount || 0).toLocaleString()} GDS<br>
                    Date: ${new Date(t.date).toLocaleString()}
                </div>
                <button class="btn-danger" onclick="quickCancelTicket('${t.id}')">Annuler</button>
            </div>
        `).join('');
        
    } catch (error) {
        console.error('Erreur recherche tickets:', error);
        alert('Erreur lors de la recherche');
    }
};

window.quickCancelTicket = async function(ticketId) {
    const reason = prompt('Motif d\'annulation:');
    if (reason) {
        try {
            await cancelTicket(ticketId, null, reason, true);
            alert('Ticket annulé avec succès');
            window.getCancellableTickets();
        } catch (error) {
            alert('Erreur annulation: ' + error.message);
        }
    }
};

// ==================== 5. ADMINISTRATION ====================

window.savePermissions = async function() {
    const userCode = document.getElementById('permUserCode')?.value;
    const role = document.getElementById('userRole')?.value;
    const permissions = Array.from(document.querySelectorAll('#permissionsGrid input:checked')).map(cb => cb.value);
    
    if (!userCode) {
        alert('Entrez un code utilisateur');
        return;
    }
    
    try {
        await saveUserPermissions(userCode, permissions, role);
        alert(`✅ Permissions enregistrées pour ${userCode}`);
    } catch (error) {
        console.error('Erreur sauvegarde permissions:', error);
        alert('Erreur lors de la sauvegarde');
    }
};

window.saveSettings = async function() {
    const defaultCommission = parseFloat(document.getElementById('defaultCommission')?.value);
    const cancelDelay = parseInt(document.getElementById('cancelDelay')?.value);
    const claimDelay = parseInt(document.getElementById('claimDelay')?.value);
    
    try {
        await saveSettingsToDB({  // ✅ Utilise le nom importé
            default_commission: defaultCommission,
            cancel_delay_minutes: cancelDelay,
            claim_delay_months: claimDelay
        });
        alert('✅ Paramètres sauvegardés');
    } catch (error) {
        console.error('Erreur sauvegarde paramètres:', error);
        alert('Erreur lors de la sauvegarde');
    }
};

window.saveLogic = async function() {
    const logic = document.getElementById('logicInput')?.value;
    if (!logic) {
        alert('Entrez la logique de paiement');
        return;
    }
    
    try {
        await saveSettingsToDB({ payment_logic: logic });  // ✅ Utilise saveSettingsToDB
        const statusDiv = document.getElementById('logicStatus');
        if (statusDiv) {
            statusDiv.innerHTML = '<div class="alert-info">✅ Logique enregistrée</div>';
            setTimeout(() => statusDiv.innerHTML = '', 3000);
        }
    } catch (error) {
        console.error('Erreur sauvegarde logique:', error);
        alert('Erreur lors de la sauvegarde');
    }
};

async function loadLogic() {
    try {
        const settings = await getSettings();
        const logicInput = document.getElementById('logicInput');
        if (logicInput && settings.payment_logic) {
            logicInput.value = settings.payment_logic;
        }
    } catch (error) {
        console.error('Erreur chargement logique:', error);
    }
}

// ==================== GESTION DE LA LOGIQUE DE PAIEMENT ====================

// Charger la configuration de paiement
async function loadPaymentConfig() {
    try {
        const config = await getPaymentConfig();
        const container = document.getElementById('paymentConfigList');
        if (!container) return;
        
        const defaultConfig = [
            { id: 1, type: 'borlette_ab', pattern: 'ab (2 derniers chiffres du tirage 700-03-35 → 00)', multiplier: 60, is_active: true, description: 'Borlette - 2 derniers chiffres (ab)' },
            { id: 2, type: 'borlette_de', pattern: 'de (2 chiffres du milieu 700-03-35 → 03)', multiplier: 20, is_active: true, description: 'Borlette - 2 chiffres du milieu (de)' },
            { id: 3, type: 'borlette_fg', pattern: 'fg (2 premiers chiffres 700-03-35 → 35)', multiplier: 10, is_active: true, description: 'Borlette - 2 premiers chiffres (fg)' },
            { id: 4, type: 'mariage_bc_de', pattern: 'bc-de ou de-bc (2 chiffres milieu + 2 chiffres fin)', multiplier: 1000, is_active: true, description: 'Mariage - bc-de ou de-bc' },
            { id: 5, type: 'lotto3', pattern: 'abc (3 chiffres 700-03-35 → 700)', multiplier: 600, is_active: true, description: 'Lotto 3 - 3 chiffres complets' },
            { id: 6, type: 'lotto4_principal', pattern: 'de-fg (03-35)', multiplier: 6000, is_active: true, description: 'Lotto 4 - Principal (de-fg)' },
            { id: 7, type: 'lotto4_bc_de', pattern: 'bc-de', multiplier: 6000, is_active: false, description: 'Lotto 4 - Option 1 (bc-de)' },
            { id: 8, type: 'lotto4_bc_fg', pattern: 'bc-fg', multiplier: 6000, is_active: false, description: 'Lotto 4 - Option 2 (bc-fg)' },
            { id: 9, type: 'lotto5_principal', pattern: 'abc-de (700-03)', multiplier: 25000, is_active: true, description: 'Lotto 5 - Principal (abc-de)' },
            { id: 10, type: 'lotto5_abc_fg', pattern: 'abc-fg (700-35)', multiplier: 25000, is_active: false, description: 'Lotto 5 - Option 1 (abc-fg)' },
            { id: 11, type: 'lotto5_cde_fg', pattern: 'cde-fg (0035? Non standard)', multiplier: 25000, is_active: false, description: 'Lotto 5 - Option 2 (cde-fg)' }
        ];
        
        let configToShow = config;
        if (config.length === 0) {
            configToShow = defaultConfig;
        }
        
        container.innerHTML = `
            <table class="transaction-table">
                <thead>
                    <tr>
                        <th>Type</th>
                        <th>Description</th>
                        <th>Multiplicateur</th>
                        <th>Actif</th>
                        <th>Actions</th>
                    </thead>
                <tbody>
                    ${configToShow.map(c => `
                        <tr>
                            <td><strong>${c.type}</strong><br><small>${c.pattern || '-'}</small></td>
                            <td>${c.description}</td>
                            <td><input type="number" id="mult_${c.id}" value="${c.multiplier}" step="1" style="width: 80px;"></td>
                            <td><input type="checkbox" id="active_${c.id}" ${c.is_active ? 'checked' : ''}></td>
                            <td><button class="btn-primary" onclick="updatePaymentConfig(${c.id}, '${c.type}')">Enregistrer</button></td>
                         </tr>
                    `).join('')}
                </tbody>
            </table>
            <div class="alert-info" style="margin-top: 15px;">
                <strong>📖 Explication des formules pour un tirage "700-03-35":</strong><br>
                - ab = 00 (multiplicateur 60x)<br>
                - de = 03 (multiplicateur 20x)<br>
                - fg = 35 (multiplicateur 10x)<br>
                - Mariage = 03-35 ou 35-03 (1000x)<br>
                - Lotto 3 = 700 (600x)<br>
                - Lotto 4 principal = 03-35 (6000x)<br>
                - Lotto 5 principal = 700-03 (25000x)
            </div>
        `;
    } catch (error) {
        console.error('Erreur chargement config paiement:', error);
    }
}

// Mettre à jour une configuration
window.updatePaymentConfig = async function(id, type) {
    const multiplier = parseFloat(document.getElementById(`mult_${id}`).value);
    const isActive = document.getElementById(`active_${id}`).checked;
    
    if (isNaN(multiplier) || multiplier <= 0) {
        alert('Multiplicateur invalide');
        return;
    }
    
    try {
        await savePaymentConfig([{
            id: id,
            type: type,
            multiplier: multiplier,
            is_active: isActive
        }]);
        
        alert(`✅ Configuration ${type} mise à jour`);
        await loadPaymentConfig();
    } catch (error) {
        console.error('Erreur mise à jour config:', error);
        alert('Erreur lors de la mise à jour');
    }
};

// Ajouter aux exports
window.updatePaymentConfig = updatePaymentConfig;

// ==================== DASHBOARD ====================

async function loadDashboard() {
    try {
        const stats = await getStats();
        
        const statsGrid = document.getElementById('statsGrid');
        if (statsGrid) {
            statsGrid.innerHTML = `
                <div class="stat-card">
                    <h3>💰 Ventes totales</h3>
                    <div class="stat-value">${(stats.totalSales || 0).toLocaleString()} GDS</div>
                </div>
                <div class="stat-card">
                    <h3>🏆 Gains payés</h3>
                    <div class="stat-value">${(stats.totalWins || 0).toLocaleString()} GDS</div>
                </div>
                <div class="stat-card">
                    <h3>📈 Bénéfice net</h3>
                    <div class="stat-value">${(stats.netProfit || 0).toLocaleString()} GDS</div>
                </div>
                <div class="stat-card">
                    <h3>💵 Commissions</h3>
                    <div class="stat-value">${(stats.totalCommission || 0).toLocaleString()} GDS</div>
                </div>
            `;
        }
        
        const tickets = await getAllTickets();
        const recent = tickets.slice(0, 5);
        const recentSalesElem = document.getElementById('recentSales');
        if (recentSalesElem) {
            recentSalesElem.innerHTML = recent.map(t => `
                <div class="ticket-item ${t.is_cancelled ? 'cancelled' : (t.is_winner ? 'winner' : '')}">
                    <strong>${t.id}</strong><br>
                    ${(() => {
                        try {
                            const items = typeof t.items === 'string' ? JSON.parse(t.items) : t.items;
                            if (Array.isArray(items)) {
                                return items.map(i => `${i.number} : ${i.amount} GDS`).join(', ');
                            }
                            return `${t.number || 'N/A'} : ${t.amount || 0} GDS`;
                        } catch(e) {
                            return 'Erreur lecture';
                        }
                    })()}<br>
                    Agent: ${t.agent_name} | ${new Date(t.date).toLocaleString()}
                    ${t.is_winner ? '<br><span class="winner-badge">🏆 Gagnant</span>' : ''}
                    ${t.is_cancelled ? '<br><span class="cancelled-badge">🗑️ Annulé</span>' : ''}
                </div>
            `).join('') || '<p>Aucune vente récente</p>';
        }
    } catch (error) {
        console.error('Error loading dashboard:', error);
    }
}


// Heure système
async function loadServerTime() {
    try {
        const { data, error } = await supabase.rpc('get_server_time');
        if (error) throw error;
        
        const serverTimeInput = document.getElementById('serverTime');
        if (serverTimeInput) {
            const date = new Date(data);
            serverTimeInput.value = date.toLocaleString('fr-FR');
        }
    } catch (error) {
        console.error('Erreur chargement heure serveur:', error);
        const serverTimeInput = document.getElementById('serverTime');
        if (serverTimeInput) {
            serverTimeInput.value = new Date().toLocaleString('fr-FR') + ' (locale)';
        }
    }
}

async function syncSystemTime() {
    const timezone = document.getElementById('timezone')?.value;
    const offset = parseFloat(document.getElementById('timeOffset')?.value) || 0;
    
    try {
        await saveSettingsToDB({
            system_timezone: timezone,
            system_time_offset: offset,
            last_sync: new Date().toISOString()
        });
        
        const statusDiv = document.getElementById('timeSyncStatus');
        if (statusDiv) {
            statusDiv.innerHTML = '<div class="alert-info">✅ Heure système synchronisée</div>';
            setTimeout(() => statusDiv.innerHTML = '', 3000);
        }
        
        await loadServerTime();
    } catch (error) {
        console.error('Erreur synchronisation:', error);
        alert('Erreur lors de la synchronisation');
    }
}


// ==================== PAIEMENT PAR ZONE ====================

// Sauvegarder le pourcentage de paiement par zone
window.savePaymentPercent = async function() {
    const zone = document.getElementById('paymentZone')?.value;
    const date = document.getElementById('paymentDate')?.value;
    const percent = parseFloat(document.getElementById('paymentPercent')?.value);
    
    if (!zone) {
        alert('Veuillez sélectionner une zone');
        return;
    }
    
    if (!date) {
        alert('Veuillez sélectionner une date');
        return;
    }
    
    if (!percent || percent <= 0) {
        alert('Veuillez entrer un pourcentage valide');
        return;
    }
    
    try {
        // Sauvegarder le pourcentage de paiement pour la zone
        const { data, error } = await supabase
            .from('payment_percentages')
            .upsert({
                zone: zone,
                date: date,
                percentage: percent,
                updated_at: new Date().toISOString(),
                updated_by: currentAdmin?.username || 'admin'
            })
            .select();
        
        if (error) throw error;
        
        alert(`✅ Pourcentage de ${percent}% enregistré pour la zone ${zone} à la date du ${new Date(date).toLocaleDateString()}`);
        
        // Réinitialiser le champ
        document.getElementById('paymentPercent').value = '';
        
        // Afficher l'historique
        await loadPaymentPercentHistory();
        
    } catch (error) {
        console.error('Erreur sauvegarde pourcentage:', error);
        alert('Erreur lors de la sauvegarde: ' + error.message);
    }
};

// Charger l'historique des pourcentages de paiement
async function loadPaymentPercentHistory() {
    try {
        const { data, error } = await supabase
            .from('payment_percentages')
            .select('*')
            .order('date', { ascending: false })
            .limit(10);
        
        if (error) throw error;
        
        const container = document.getElementById('paymentPercentHistory');
        if (!container) return;
        
        if (!data || data.length === 0) {
            container.innerHTML = '<p>Aucun historique trouvé</p>';
            return;
        }
        
        container.innerHTML = `
            <table class="transaction-table">
                <thead>
                    <tr>
                        <th>Zone</th>
                        <th>Date</th>
                        <th>Pourcentage</th>
                        <th>Enregistré par</th>
                        <th>Date modification</th>
                    </tr>
                </thead>
                <tbody>
                    ${data.map(p => `
                        <tr>
                            <td>${p.zone}</td>
                            <td>${new Date(p.date).toLocaleDateString()}</td>
                            <td><strong>${p.percentage}%</strong></td>
                            <td>${p.updated_by || '-'}</td>
                            <td>${new Date(p.updated_at).toLocaleString()}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    } catch (error) {
        console.error('Erreur chargement historique:', error);
    }
}

// ==================== GÉNÉRATION DES COMMISSIONS ====================

// Générer et payer les commissions
window.generateCommissionPayment = async function() {
    const period = document.getElementById('commissionPeriod')?.value;
    
    if (!period) {
        alert('Veuillez sélectionner une période');
        return;
    }
    
    // Confirmation
    if (!confirm(`Générer et payer les commissions pour la période ${period === 'daily' ? 'journalière' : (period === 'weekly' ? 'hebdomadaire' : 'mensuelle')} ?`)) {
        return;
    }
    
    try {
        // Calculer la période
        const now = new Date();
        let startDate, endDate;
        
        if (period === 'daily') {
            startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
        } else if (period === 'weekly') {
            const dayOfWeek = now.getDay();
            startDate = new Date(now);
            startDate.setDate(now.getDate() - dayOfWeek);
            startDate.setHours(0, 0, 0, 0);
            endDate = new Date(startDate);
            endDate.setDate(startDate.getDate() + 7);
        } else {
            startDate = new Date(now.getFullYear(), now.getMonth(), 1);
            endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0);
            endDate.setHours(23, 59, 59, 999);
        }
        
        // Récupérer les agents vendeurs
        const agents = await getAgents();
        const sellers = agents.filter(a => a.type === 'seller' && !a.is_blocked);
        
        // Récupérer les tickets de la période pour chaque vendeur
        let commissions = [];
        let totalCommission = 0;
        
        for (const seller of sellers) {
            const { data: tickets, error } = await supabase
                .from('tickets')
                .select('total_amount')
                .eq('agent_id', seller.id)
                .eq('is_cancelled', false)
                .gte('date', startDate.toISOString())
                .lte('date', endDate.toISOString());
            
            if (error) continue;
            
            const totalSales = tickets.reduce((sum, t) => sum + (t.total_amount || 0), 0);
            const commissionRate = seller.commission_rate || 0.05;
            const commissionAmount = totalSales * commissionRate;
            
            if (commissionAmount > 0) {
                commissions.push({
                    agent_id: seller.id,
                    agent_name: seller.agent_name,
                    zone: seller.zone,
                    total_sales: totalSales,
                    commission_rate: commissionRate,
                    commission_amount: commissionAmount
                });
                totalCommission += commissionAmount;
            }
        }
        
        if (commissions.length === 0) {
            alert('Aucune commission à payer pour cette période');
            return;
        }
        
        // Afficher l'aperçu avant validation
        const previewHtml = `
            <div class="card" style="margin-top: 20px;">
                <h4>Aperçu des commissions à payer</h4>
                <table class="transaction-table">
                    <thead>
                        <tr>
                            <th>Agent</th>
                            <th>Zone</th>
                            <th>Ventes</th>
                            <th>Taux</th>
                            <th>Commission</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${commissions.map(c => `
                            <tr>
                                <td>${c.agent_name}</td>
                                <td>${c.zone || '-'}</td>
                                <td>${c.total_sales.toLocaleString()} GDS</td>
                                <td>${(c.commission_rate * 100).toFixed(1)}%</td>
                                <td class="balance-positive">${c.commission_amount.toLocaleString()} GDS</td>
                            </tr>
                        `).join('')}
                    </tbody>
                    <tfoot>
                        <tr style="background: var(--light); font-weight: bold;">
                            <td colspan="4">Total commissions</td>
                            <td class="balance-positive">${totalCommission.toLocaleString()} GDS</td>
                        </tr>
                    </tfoot>
                </table>
                <div class="form-row" style="margin-top: 15px;">
                    <button class="btn-primary" onclick="confirmCommissionPayment('${period}', '${startDate.toISOString()}', '${endDate.toISOString()}')">
                        <i class="fas fa-check-circle"></i> Confirmer le paiement
                    </button>
                    <button class="btn-secondary" onclick="document.getElementById('commissionPreview').innerHTML = ''">
                        <i class="fas fa-times"></i> Annuler
                    </button>
                </div>
            </div>
        `;
        
        const previewDiv = document.getElementById('commissionPreview');
        if (previewDiv) {
            previewDiv.innerHTML = previewHtml;
        }
        
        // Stocker les données pour la confirmation
        window.pendingCommissions = { commissions, period, startDate, endDate, totalCommission };
        
    } catch (error) {
        console.error('Erreur génération commissions:', error);
        alert('Erreur lors de la génération des commissions: ' + error.message);
    }
};

// Confirmer le paiement des commissions
window.confirmCommissionPayment = async function(period, startDate, endDate) {
    if (!window.pendingCommissions) {
        alert('Aucune commission en attente');
        return;
    }
    
    const { commissions, totalCommission } = window.pendingCommissions;
    
    if (!confirm(`Confirmer le paiement de ${totalCommission.toLocaleString()} GDS pour les commissions ?`)) {
        return;
    }
    
    try {
        // Vérifier le solde du compte CA01
        const { data: ca01, error: ca01Error } = await supabase
            .from('system_accounts')
            .select('balance')
            .eq('code', 'CA01')
            .single();
        
        if (ca01Error) throw ca01Error;
        
        if (ca01.balance < totalCommission) {
            alert(`⚠️ Solde insuffisant sur CA01. Solde actuel: ${ca01.balance.toLocaleString()} GDS, besoin de ${totalCommission.toLocaleString()} GDS`);
            return;
        }
        
        // Déduire du compte CA01
        await supabase
            .from('system_accounts')
            .update({ balance: ca01.balance - totalCommission })
            .eq('code', 'CA01');
        
        // Enregistrer les paiements de commissions
        for (const commission of commissions) {
            // Mettre à jour la commission cumulée de l'agent
            await supabase
                .from('agents')
                .update({ 
                    commission: (commission.commission_amount || 0)
                })
                .eq('id', commission.agent_id);
            
            // Enregistrer la transaction
            await supabase
                .from('transactions')
                .insert([{
                    source_account: 'CA01',
                    dest_account: commission.agent_name,
                    amount: commission.commission_amount,
                    reason: `Paiement commission ${period} - ${new Date(startDate).toLocaleDateString()} au ${new Date(endDate).toLocaleDateString()}`,
                    date: new Date().toISOString(),
                    type: 'commission'
                }]);
        }
        
        // Enregistrer le paiement global
        await supabase
            .from('commission_payments')
            .insert([{
                period: period,
                start_date: startDate,
                end_date: endDate,
                total_amount: totalCommission,
                agents_count: commissions.length,
                paid_at: new Date().toISOString(),
                paid_by: currentAdmin?.username || 'admin'
            }]);
        
        alert(`✅ Paiement des commissions effectué avec succès\nTotal: ${totalCommission.toLocaleString()} GDS\n${commissions.length} agents payés`);
        
        // Nettoyer
        const previewDiv = document.getElementById('commissionPreview');
        if (previewDiv) previewDiv.innerHTML = '';
        window.pendingCommissions = null;
        
        // Recharger les stats
        await loadDashboard();
        await loadUsersList();
        await loadAccountsList();
        
    } catch (error) {
        console.error('Erreur paiement commissions:', error);
        alert('Erreur lors du paiement des commissions: ' + error.message);
    }
};

// Charger l'historique des paiements de commissions
async function loadCommissionPaymentHistory() {
    try {
        const { data, error } = await supabase
            .from('commission_payments')
            .select('*')
            .order('paid_at', { ascending: false })
            .limit(20);
        
        if (error) throw error;
        
        const container = document.getElementById('commissionPaymentHistory');
        if (!container) return;
        
        if (!data || data.length === 0) {
            container.innerHTML = '<p>Aucun historique de paiement</p>';
            return;
        }
        
        container.innerHTML = `
            <table class="transaction-table">
                <thead>
                    <tr>
                        <th>Date paiement</th>
                        <th>Période</th>
                        <th>Nombre agents</th>
                        <th>Montant total</th>
                        <th>Payé par</th>
                    </tr>
                </thead>
                <tbody>
                    ${data.map(p => `
                        <tr>
                            <td>${new Date(p.paid_at).toLocaleString()}</td>
                            <td>${p.period === 'daily' ? 'Journalier' : (p.period === 'weekly' ? 'Hebdomadaire' : 'Mensuel')}</td>
                            <td>${p.agents_count}</td>
                            <td class="balance-positive">${(p.total_amount || 0).toLocaleString()} GDS</td>
                            <td>${p.paid_by || '-'}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    } catch (error) {
        console.error('Erreur chargement historique:', error);
    }
}

// ==================== IMPORT EXCEL ====================

// Importer un fichier Excel pour le contrôle des paiements
window.importExcel = async function() {
    const fileInput = document.getElementById('excelFile');
    const previewDiv = document.getElementById('excelPreview');
    
    if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
        alert('Veuillez sélectionner un fichier Excel');
        return;
    }
    
    const file = fileInput.files[0];
    
    // Vérifier l'extension
    const allowedExtensions = ['.xlsx', '.xls', '.csv'];
    const fileExt = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
    if (!allowedExtensions.includes(fileExt)) {
        alert('Format de fichier non supporté. Utilisez .xlsx, .xls ou .csv');
        return;
    }
    
    previewDiv.innerHTML = '<div class="alert-info">Chargement du fichier en cours...</div>';
    
    try {
        // Utiliser SheetJS pour lire le fichier Excel
        const data = await readExcelFile(file);
        
        if (!data || data.length === 0) {
            previewDiv.innerHTML = '<div class="alert-warning">Le fichier est vide ou ne contient pas de données valides</div>';
            return;
        }
        
        // Afficher l'aperçu
        displayExcelPreview(data);
        
        // Proposer l'import
        if (confirm(`Le fichier contient ${data.length} lignes de données. Voulez-vous les importer ?`)) {
            await importPaymentData(data);
        }
        
    } catch (error) {
        console.error('Erreur lecture fichier:', error);
        previewDiv.innerHTML = `<div class="alert-warning">Erreur lors de la lecture du fichier: ${error.message}</div>`;
    }
};

// Lire le fichier Excel avec SheetJS
async function readExcelFile(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        
        reader.onload = function(e) {
            try {
                const data = new Uint8Array(e.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
                
                // Prendre la première feuille
                const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
                const jsonData = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });
                
                // Nettoyer les données
                const cleanedData = cleanExcelData(jsonData);
                resolve(cleanedData);
            } catch (error) {
                reject(error);
            }
        };
        
        reader.onerror = function(error) {
            reject(error);
        };
        
        reader.readAsArrayBuffer(file);
    });
}

// Nettoyer les données Excel
function cleanExcelData(rawData) {
    if (!rawData || rawData.length === 0) return [];
    
    // Chercher l'en-tête (ligne avec CODIGO, BALANCE ANTERIOR, etc.)
    let headerRow = -1;
    let headers = [];
    
    for (let i = 0; i < Math.min(rawData.length, 20); i++) {
        const row = rawData[i];
        if (row && row.length > 0) {
            const firstCell = String(row[0] || '').toUpperCase();
            if (firstCell.includes('CODIGO') || firstCell === 'CODIGO' || firstCell === 'CODE') {
                headerRow = i;
                headers = row;
                break;
            }
        }
    }
    
    if (headerRow === -1) {
        // Si pas d'en-tête, utiliser la première ligne comme référence
        headerRow = 0;
        headers = rawData[0] || [];
    }
    
    // Extraire les données
    const dataRows = [];
    for (let i = headerRow + 1; i < rawData.length; i++) {
        const row = rawData[i];
        if (!row || row.length === 0) continue;
        
        // Vérifier si la ligne est vide
        const isEmpty = row.every(cell => !cell || String(cell).trim() === '');
        if (isEmpty) continue;
        
        const code = String(row[0] || '').trim();
        if (!code || code === '0' || code === '') continue;
        
        dataRows.push({
            code: code,
            balance_anterieur: parseFloat(row[1]) || 0,
            total_premio: parseFloat(row[2]) || 0,
            transferencia: parseFloat(row[3]) || 0,
            pendiente: parseFloat(row[4]) || 0,
            balance_actual: parseFloat(row[5]) || 0,
            venta: parseFloat(row[7]) || 0,
            raw: row
        });
    }
    
    return dataRows;
}

// Afficher l'aperçu du fichier Excel
function displayExcelPreview(data) {
    const previewDiv = document.getElementById('excelPreview');
    if (!previewDiv) return;
    
    if (data.length === 0) {
        previewDiv.innerHTML = '<div class="alert-warning">Aucune donnée valide trouvée</div>';
        return;
    }
    
    let totalBalance = 0;
    let totalVentas = 0;
    let totalPremios = 0;
    
    data.forEach(row => {
        totalBalance += row.balance_actual || 0;
        totalVentas += row.venta || 0;
        totalPremios += row.total_premio || 0;
    });
    
    previewDiv.innerHTML = `
        <div class="card" style="margin-top: 10px;">
            <h4>Aperçu des données importées</h4>
            <table class="transaction-table">
                <thead>
                    <tr>
                        <th>Code</th>
                        <th>Balance Antérieur</th>
                        <th>Total Premio Non Payé</th>
                        <th>Transferencia</th>
                        <th>Pendiente</th>
                        <th>Balance Actuel</th>
                        <th>Vente</th>
                    </thead>
                <tbody>
                    ${data.slice(0, 10).map(row => `
                        <tr>
                            <td><strong>${row.code}</strong></td>
                            <td>${(row.balance_anterieur || 0).toLocaleString()} GDS</td>
                            <td class="${(row.total_premio || 0) > 0 ? 'balance-positive' : ''}">${(row.total_premio || 0).toLocaleString()} GDS</td>
                            <td class="${(row.transferencia || 0) > 0 ? 'balance-positive' : ''}">${(row.transferencia || 0).toLocaleString()} GDS</td>
                            <td>${(row.pendiente || 0).toLocaleString()} GDS</td>
                            <td class="balance-positive">${(row.balance_actual || 0).toLocaleString()} GDS</td>
                            <td>${(row.venta || 0).toLocaleString()} GDS</td>
                        </tr>
                    `).join('')}
                </tbody>
                ${data.length > 10 ? `<tr><td colspan="7" style="text-align: center;">... et ${data.length - 10} autres lignes</td></tr>` : ''}
                <tfoot style="background: var(--light); font-weight: bold;">
                    <tr>
                        <td>Total</td>
                        <td>${totalBalance.toLocaleString()} GDS</td>
                        <td>${totalPremios.toLocaleString()} GDS</td>
                        <td>-</td>
                        <td>-</td>
                        <td>${totalBalance.toLocaleString()} GDS</td>
                        <td>${totalVentas.toLocaleString()} GDS</td>
                    </tr>
                </tfoot>
            </table>
            <div class="alert-info" style="margin-top: 10px;">
                <strong>Récapitulatif:</strong><br>
                - ${data.length} vendeurs traités<br>
                - Total ventes: ${totalVentas.toLocaleString()} GDS<br>
                - Total balance: ${totalBalance.toLocaleString()} GDS<br>
                - Total premios non payés: ${totalPremios.toLocaleString()} GDS
            </div>
        </div>
    `;
}

// Importer les données de paiement
async function importPaymentData(data) {
    const results = {
        success: 0,
        errors: 0,
        details: []
    };
    
    for (const row of data) {
        try {
            // Chercher l'agent par son code
            const { data: agent, error: agentError } = await supabase
                .from('agents')
                .select('*')
                .or(`agent_name.eq.${row.code},username.eq.${row.code}`)
                .maybeSingle();
            
            if (agentError || !agent) {
                results.errors++;
                results.details.push({ code: row.code, error: 'Agent non trouvé' });
                continue;
            }
            
            // Mettre à jour le solde de l'agent (total_sales)
            const newBalance = (row.balance_actual || 0);
            
            await supabase
                .from('agents')
                .update({ 
                    total_sales: newBalance,
                    last_balance_update: new Date().toISOString()
                })
                .eq('id', agent.id);
            
            // Enregistrer le contrôle de paiement
            await supabase
                .from('payment_controls')
                .insert([{
                    agent_id: agent.id,
                    agent_code: row.code,
                    balance_anterieur: row.balance_anterieur || 0,
                    total_premio: row.total_premio || 0,
                    transferencia: row.transferencia || 0,
                    pendiente: row.pendiente || 0,
                    balance_actual: row.balance_actual || 0,
                    venta: row.venta || 0,
                    import_date: new Date().toISOString(),
                    imported_by: currentAdmin?.username || 'admin'
                }]);
            
            results.success++;
            results.details.push({ code: row.code, success: true });
            
        } catch (error) {
            console.error(`Erreur import pour ${row.code}:`, error);
            results.errors++;
            results.details.push({ code: row.code, error: error.message });
        }
    }
    
    // Afficher le résultat
    const previewDiv = document.getElementById('excelPreview');
    if (previewDiv) {
        previewDiv.innerHTML += `
            <div class="alert-${results.errors === 0 ? 'info' : 'warning'}" style="margin-top: 15px;">
                <strong>Résultat de l'import:</strong><br>
                ✅ Importés avec succès: ${results.success}<br>
                ❌ Erreurs: ${results.errors}<br>
                ${results.errors > 0 ? `<details><summary>Détail des erreurs</summary>${results.details.filter(d => d.error).map(d => `${d.code}: ${d.error}`).join('<br>')}</details>` : ''}
            </div>
        `;
    }
    
    alert(`Import terminé: ${results.success} réussis, ${results.errors} erreurs`);
    
    // Recharger les listes
    await loadUsersList();
    await loadAccountsList();
    
    // Réinitialiser l'input file
    document.getElementById('excelFile').value = '';
}

// Charger l'historique des contrôles de paiement
async function loadPaymentControlsHistory() {
    try {
        const { data, error } = await supabase
            .from('payment_controls')
            .select('*, agents(agent_name, name, zone)')
            .order('import_date', { ascending: false })
            .limit(50);
        
        if (error) throw error;
        
        const container = document.getElementById('paymentControlsHistory');
        if (!container) return;
        
        if (!data || data.length === 0) {
            container.innerHTML = '<p>Aucun historique de contrôle trouvé</p>';
            return;
        }
        
        container.innerHTML = `
            <table class="transaction-table">
                <thead>
                    <tr>
                        <th>Date</th>
                        <th>Agent</th>
                        <th>Zone</th>
                        <th>Balance Antérieur</th>
                        <th>Vente</th>
                        <th>Balance Actuel</th>
                        <th>Importé par</th>
                    </thead>
                <tbody>
                    ${data.map(p => `
                        <tr>
                            <td>${new Date(p.import_date).toLocaleString()}</td>
                            <td><strong>${p.agent_code}</strong><br>${p.agents?.name || '-'}</td>
                            <td>${p.agents?.zone || '-'}</td>
                            <td>${(p.balance_anterieur || 0).toLocaleString()} GDS</td>
                            <td>${(p.venta || 0).toLocaleString()} GDS</td>
                            <td class="balance-positive">${(p.balance_actual || 0).toLocaleString()} GDS</td>
                            <td>${p.imported_by || '-'}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    } catch (error) {
        console.error('Erreur chargement historique:', error);
    }
}

// ==================== FONCTIONS MANQUANTES ====================

// Générer commissions par zone
window.generateCommissionsByZone = async function() {
    try {
        const agents = await getAgents();
        const sellers = agents.filter(a => a.type === 'seller' && !a.is_blocked);
        
        // Grouper par zone
        const byZone = {};
        sellers.forEach(agent => {
            const zone = agent.zone || 'Non défini';
            if (!byZone[zone]) {
                byZone[zone] = { totalSales: 0, totalCommission: 0, sellers: [] };
            }
            byZone[zone].totalSales += agent.total_sales || 0;
            byZone[zone].totalCommission += agent.commission || 0;
            byZone[zone].sellers.push(agent);
        });
        
        let commissionHtml = '<h3>Commissions par zone</h3>';
        
        for (const [zone, data] of Object.entries(byZone)) {
            commissionHtml += `
                <div class="card" style="margin-top: 15px;">
                    <h4>📍 ${zone.toUpperCase()}</h4>
                    <p>Ventes totales: <strong>${data.totalSales.toLocaleString()} GDS</strong></p>
                    <p>Commissions totales: <strong style="color: var(--success);">${data.totalCommission.toLocaleString()} GDS</strong></p>
                    <details>
                        <summary>Détail par vendeur</summary>
                        <table class="transaction-table">
                            <thead>
                                <tr><th>Vendeur</th><th>Ventes</th><th>Taux</th><th>Commission</th></tr>
                            </thead>
                            <tbody>
                                ${data.sellers.map(s => `
                                    <tr>
                                        <td>${s.agent_name} (${s.name || '-'})点
                                        <td>${(s.total_sales || 0).toLocaleString()} GDS点
                                        <td>${((s.commission_rate || 0.05) * 100).toFixed(1)}%点
                                        <td class="balance-positive">${(s.commission || 0).toLocaleString()} GDS点
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </details>
                </div>
            `;
        }
        
        const totalCommissions = Object.values(byZone).reduce((sum, z) => sum + z.totalCommission, 0);
        commissionHtml += `
            <div class="stat-card" style="margin-top: 20px;">
                <h3>Total général des commissions</h3>
                <div class="stat-value">${totalCommissions.toLocaleString()} GDS</div>
            </div>
        `;
        
        const commissionResult = document.getElementById('commissionResult');
        if (commissionResult) {
            commissionResult.innerHTML = commissionHtml;
        }
    } catch (error) {
        console.error('Erreur génération commissions par zone:', error);
        alert('Erreur lors de la génération des commissions par zone');
    }
};

// Créer utilisateur admin/manager
window.createAdminUser = async function() {
    const name = document.getElementById('newAdminName')?.value;
    const username = document.getElementById('newAdminUsername')?.value;
    const password = document.getElementById('newAdminPassword')?.value;
    const role = document.getElementById('newAdminRole')?.value;
    
    if (!name || !username || !password) {
        alert('Veuillez remplir tous les champs');
        return;
    }
    
    try {
        await createAgent({
            username: username,
            password: password,
            name: name,
            agent_name: username,
            zone: 'admin',
            type: role,
            commission_rate: 0,
            is_admin: true,
            is_blocked: false,
            total_sales: 0,
            commission: 0,
            sale_limit: 0,
            pay_limit: 0
        });
        
        alert(`✅ Utilisateur ${username} (${role}) créé avec succès`);
        document.getElementById('newAdminName').value = '';
        document.getElementById('newAdminUsername').value = '';
        document.getElementById('newAdminPassword').value = '';
        await loadUsersList();
        await loadPOSList();
    } catch (error) {
        console.error('Erreur création admin:', error);
        alert('Erreur lors de la création: ' + error.message);
    }
};

// Sauvegarder logique personnalisée
window.saveCustomLogic = async function() {
    const logic = document.getElementById('customLogic')?.value;
    if (!logic) {
        alert('Entrez la logique personnalisée');
        return;
    }
    
    try {
        await supabase
            .from('custom_payment_logic')
            .upsert({
                id: 1,
                logic: logic,
                updated_at: new Date().toISOString(),
                updated_by: currentAdmin?.username || 'admin'
            });
        
        const statusDiv = document.getElementById('customLogicStatus');
        if (statusDiv) {
            statusDiv.innerHTML = '<div class="alert-info">✅ Logique personnalisée enregistrée</div>';
            setTimeout(() => statusDiv.innerHTML = '', 3000);
        }
    } catch (error) {
        console.error('Erreur sauvegarde logique personnalisée:', error);
        alert('Erreur lors de la sauvegarde: ' + error.message);
    }
};

// Charger logique personnalisée
async function loadCustomLogic() {
    try {
        const { data, error } = await supabase
            .from('custom_payment_logic')
            .select('logic')
            .eq('id', 1)
            .maybeSingle();
        
        if (!error && data && data.logic) {
            const customLogic = document.getElementById('customLogic');
            if (customLogic) customLogic.value = data.logic;
        }
    } catch (error) {
        console.error('Erreur chargement logique personnalisée:', error);
    }
}


// js/admin.js - Ajouter à la fin du fichier

// ==================== FONCTIONS MANQUANTES AJOUTÉES ====================

// Générer les commissions par vendeur
window.generateCommissions = async function() {
    try {
        const agents = await getAgents();
        const sellers = agents.filter(a => a.type === 'seller' && !a.is_blocked);
        
        let commissionHtml = '<h4>Commissions par vendeur</h4><table class="transaction-table"><thead><tr><th>Agent</th><th>Ventes</th><th>Taux</th><th>Commission</th></tr></thead><tbody>';
        
        sellers.forEach(agent => {
            const commission = agent.commission || 0;
            commissionHtml += `
                <tr>
                    <td>${agent.agent_name} (${agent.name || '-'})</td>
                    <td>${(agent.total_sales || 0).toLocaleString()} GDS</td>
                    <td>${((agent.commission_rate || 0.05) * 100).toFixed(1)}%</td>
                    <td class="balance-positive">${commission.toLocaleString()} GDS</td>
                </tr>
            `;
        });
        
        commissionHtml += '</tbody></table>';
        
        const commissionResult = document.getElementById('commissionResult');
        if (commissionResult) {
            commissionResult.innerHTML = commissionHtml;
        }
    } catch (error) {
        console.error('Erreur génération commissions:', error);
        alert('Erreur lors de la génération des commissions');
    }
};

// Générer les commissions par zone
window.generateCommissionsByZone = async function() {
    try {
        const agents = await getAgents();
        const sellers = agents.filter(a => a.type === 'seller' && !a.is_blocked);
        
        // Grouper par zone
        const byZone = {};
        sellers.forEach(agent => {
            const zone = agent.zone || 'Non défini';
            if (!byZone[zone]) {
                byZone[zone] = { totalSales: 0, totalCommission: 0, sellers: [] };
            }
            byZone[zone].totalSales += agent.total_sales || 0;
            byZone[zone].totalCommission += agent.commission || 0;
            byZone[zone].sellers.push(agent);
        });
        
        let commissionHtml = '<h3>Commissions par zone</h3>';
        
        for (const [zone, data] of Object.entries(byZone)) {
            commissionHtml += `
                <div class="card" style="margin-top: 15px;">
                    <h4>📍 ${zone.toUpperCase()}</h4>
                    <p>Ventes totales: <strong>${data.totalSales.toLocaleString()} GDS</strong></p>
                    <p>Commissions totales: <strong style="color: var(--success);">${data.totalCommission.toLocaleString()} GDS</strong></p>
                    <details>
                        <summary>Détail par vendeur</summary>
                        <table class="transaction-table">
                            <thead><tr><th>Vendeur</th><th>Ventes</th><th>Taux</th><th>Commission</th></tr></thead>
                            <tbody>
                                ${data.sellers.map(s => `
                                    <tr>
                                        <td>${s.agent_name} (${s.name || '-'})</td>
                                        <td>${(s.total_sales || 0).toLocaleString()} GDS</td>
                                        <td>${((s.commission_rate || 0.05) * 100).toFixed(1)}%</td>
                                        <td class="balance-positive">${(s.commission || 0).toLocaleString()} GDS</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </details>
                </div>
            `;
        }
        
        const totalCommissions = Object.values(byZone).reduce((sum, z) => sum + z.totalCommission, 0);
        commissionHtml += `
            <div class="stat-card" style="margin-top: 20px;">
                <h3>Total général des commissions</h3>
                <div class="stat-value">${totalCommissions.toLocaleString()} GDS</div>
            </div>
        `;
        
        const commissionResult = document.getElementById('commissionResult');
        if (commissionResult) {
            commissionResult.innerHTML = commissionHtml;
        }
    } catch (error) {
        console.error('Erreur génération commissions par zone:', error);
        alert('Erreur lors de la génération des commissions par zone');
    }
};

// Charger l'historique des contrôles de paiement
window.loadPaymentControlsHistory = async function() {
    try {
        const { data, error } = await supabase
            .from('payment_controls')
            .select('*, agents(agent_name, name, zone)')
            .order('import_date', { ascending: false })
            .limit(50);
        
        if (error) throw error;
        
        const container = document.getElementById('paymentControlsHistory');
        if (!container) return;
        
        if (!data || data.length === 0) {
            container.innerHTML = '<p>Aucun historique de contrôle trouvé</p>';
            return;
        }
        
        container.innerHTML = `
            <table class="transaction-table">
                <thead>
                    <tr><th>Date</th><th>Agent</th><th>Zone</th><th>Balance Antérieur</th><th>Vente</th><th>Balance Actuel</th><th>Importé par</th></tr>
                </thead>
                <tbody>
                    ${data.map(p => `
                        <tr>
                            <td>${new Date(p.import_date).toLocaleString()}</td>
                            <td><strong>${p.agent_code}</strong><br>${p.agents?.name || '-'}</td>
                            <td>${p.agents?.zone || '-'}</td>
                            <td>${(p.balance_anterieur || 0).toLocaleString()} GDS</td>
                            <td>${(p.venta || 0).toLocaleString()} GDS</td>
                            <td class="balance-positive">${(p.balance_actual || 0).toLocaleString()} GDS</td>
                            <td>${p.imported_by || '-'}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    } catch (error) {
        console.error('Erreur chargement historique:', error);
    }
};

// Importer Excel
window.importExcel = async function() {
    const fileInput = document.getElementById('excelFile');
    const previewDiv = document.getElementById('excelPreview');
    
    if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
        alert('Veuillez sélectionner un fichier Excel');
        return;
    }
    
    const file = fileInput.files[0];
    
    // Vérifier l'extension
    const allowedExtensions = ['.xlsx', '.xls', '.csv'];
    const fileExt = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
    if (!allowedExtensions.includes(fileExt)) {
        alert('Format de fichier non supporté. Utilisez .xlsx, .xls ou .csv');
        return;
    }
    
    previewDiv.innerHTML = '<div class="alert-info">Chargement du fichier en cours...</div>';
    
    try {
        const data = await readExcelFile(file);
        
        if (!data || data.length === 0) {
            previewDiv.innerHTML = '<div class="alert-warning">Le fichier est vide ou ne contient pas de données valides</div>';
            return;
        }
        
        displayExcelPreview(data);
        
        if (confirm(`Le fichier contient ${data.length} lignes de données. Voulez-vous les importer ?`)) {
            await importPaymentData(data);
        }
        
    } catch (error) {
        console.error('Erreur lecture fichier:', error);
        previewDiv.innerHTML = `<div class="alert-warning">Erreur lors de la lecture du fichier: ${error.message}</div>`;
    }
};

// Sauvegarder le pourcentage de paiement
window.savePaymentPercent = async function() {
    const zone = document.getElementById('paymentZone')?.value;
    const date = document.getElementById('paymentDate')?.value;
    const percent = parseFloat(document.getElementById('paymentPercent')?.value);
    
    if (!zone) {
        alert('Veuillez sélectionner une zone');
        return;
    }
    
    if (!date) {
        alert('Veuillez sélectionner une date');
        return;
    }
    
    if (!percent || percent <= 0) {
        alert('Veuillez entrer un pourcentage valide');
        return;
    }
    
    try {
        const { data, error } = await supabase
            .from('payment_percentages')
            .upsert({
                zone: zone,
                date: date,
                percentage: percent,
                updated_at: new Date().toISOString(),
                updated_by: currentAdmin?.username || 'admin'
            })
            .select();
        
        if (error) throw error;
        
        alert(`✅ Pourcentage de ${percent}% enregistré pour la zone ${zone} à la date du ${new Date(date).toLocaleDateString()}`);
        
        document.getElementById('paymentPercent').value = '';
        await loadPaymentPercentHistory();
        
    } catch (error) {
        console.error('Erreur sauvegarde pourcentage:', error);
        alert('Erreur lors de la sauvegarde: ' + error.message);
    }
};

// Charger l'historique des pourcentages de paiement
window.loadPaymentPercentHistory = async function() {
    try {
        const { data, error } = await supabase
            .from('payment_percentages')
            .select('*')
            .order('date', { ascending: false })
            .limit(10);
        
        if (error) throw error;
        
        const container = document.getElementById('paymentPercentHistory');
        if (!container) return;
        
        if (!data || data.length === 0) {
            container.innerHTML = '<p>Aucun historique trouvé</p>';
            return;
        }
        
        container.innerHTML = `
            <table class="transaction-table">
                <thead>
                    <tr><th>Zone</th><th>Date</th><th>Pourcentage</th><th>Enregistré par</th><th>Date modification</th></tr>
                </thead>
                <tbody>
                    ${data.map(p => `
                        <tr>
                            <td>${p.zone}</td>
                            <td>${new Date(p.date).toLocaleDateString()}</td>
                            <td><strong>${p.percentage}%</strong></td>
                            <td>${p.updated_by || '-'}</td>
                            <td>${new Date(p.updated_at).toLocaleString()}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    } catch (error) {
        console.error('Erreur chargement historique:', error);
    }
};


// ==================== FONCTIONS UTILITAIRES ====================

// Exports supplémentaires
window.loadUsersList = loadUsersList;
window.loadAccountsList = loadAccountsList;
window.loadLimitsList = loadLimitsList;
window.loadBlockedNumbersList = loadBlockedNumbersList;
window.loadDrawingsHistory = loadDrawingsHistory;
window.loadPOSList = loadPOSList;
window.loadLogic = loadLogic;
window.syncSystemTime = syncSystemTime;
window.createAdminUser = createAdminUser;
window.generateCommissionsByZone = generateCommissionsByZone;
window.loadPaymentPercentHistory = loadPaymentPercentHistory;
window.loadCommissionPaymentHistory = loadCommissionPaymentHistory;
window.loadPaymentControlsHistory = loadPaymentControlsHistory;
window.confirmCommissionPayment = confirmCommissionPayment;
window.saveCustomLogic = saveCustomLogic;
window.loadCustomLogic = loadCustomLogic;