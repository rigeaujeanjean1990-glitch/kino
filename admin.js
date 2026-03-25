// js/agent.js - Version corrigée (sans doublon)
import { supabase, getAgentTickets, createTicket, cancelTicket as cancelTicketAPI, getAgentStats, getBallLimits, getBlockedNumbers } from './supabase-client.js';

let currentUser = null;
let currentItems = [];
let currentTicketTab = 'all';

// ==================== INITIALISATION ====================

document.addEventListener('DOMContentLoaded', async () => {
    console.log('Agent page loaded');
    const storedUser = sessionStorage.getItem('agentUser');
    if (!storedUser) {
        console.log('No stored user, redirecting to login');
        window.location.href = 'agentlogin.html';
        return;
    }
    
    try {
        currentUser = JSON.parse(storedUser);
        console.log('Current user from session:', currentUser);

        // Vérifier que l'utilisateur existe toujours et n'est pas bloqué
        const { data: user, error } = await supabase
            .from('agents')
            .select('*')
            .eq('id', currentUser.id)
            .maybeSingle();
        
        if (error) {
            console.error('Error checking user:', error);
        }
        
        if (!user || user.is_admin || user.is_blocked) {
            console.error('Session invalide ou utilisateur bloqué');
            sessionStorage.removeItem('agentUser');
            window.location.href = 'agentlogin.html';
            return;
        }
        
        // Mettre à jour les infos de l'agent avec les données fraîches de la DB
        currentUser = {
            ...currentUser,
            ...user,
            sale_limit: user.sale_limit || 0,
            pay_limit: user.pay_limit || 0,
            total_sales: user.total_sales || 0
        };
        
        // Afficher les infos agent
        const agentInfo = document.getElementById('agentInfo');
        if (agentInfo) {
            agentInfo.innerHTML = `<strong style="color:white;">${currentUser.agent_name || currentUser.name}</strong><br><small style="color:#ccc;">${currentUser.zone || 'Zone non définie'}</small>`;
        }
        
        // Vérifier si l'agent est bloqué
        if (currentUser.is_blocked) {
            const blockedAlert = document.getElementById('blockedAlert');
            if (blockedAlert) blockedAlert.style.display = 'block';
            const printBtn = document.getElementById('printTicketBtn');
            const addBtn = document.getElementById('addNumberBtn');
            if (printBtn) printBtn.disabled = true;
            if (addBtn) addBtn.disabled = true;
            return;
        }
        
        await loadAgentStats();
        await loadTickets();
        
        // Rafraîchir les stats toutes les 30 secondes
        setInterval(loadAgentStats, 30000);
        
        console.log('Agent page ready');
        
    } catch (error) {
        console.error('Erreur chargement:', error);
        sessionStorage.removeItem('agentUser');
        window.location.href = 'agentlogin.html';
    }
});

// ==================== FONCTIONS UTILITAIRES ====================

function generateTicketId() {
    const date = new Date();
    const year = date.getFullYear();
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const day = date.getDate().toString().padStart(2, '0');
    const hours = date.getHours().toString().padStart(2, '0');
    const minutes = date.getMinutes().toString().padStart(2, '0');
    const seconds = date.getSeconds().toString().padStart(2, '0');
    return `TKT-${year}${month}${day}-${hours}${minutes}${seconds}`;
}

window.agentLogout = function() {
    console.log('Logging out');
    sessionStorage.removeItem('agentUser');
    window.location.href = 'agentlogin.html';
};

// ==================== AJOUT DE NUMÉROS ====================

async function addNumber() {
    console.log('addNumber called');
    
    const numberInput = document.getElementById('inputNumber');
    const amountInput = document.getElementById('inputAmount');
    const typeSelect = document.getElementById('inputType');
    
    if (!numberInput || !amountInput || !typeSelect) {
        console.error('Required elements not found');
        alert('Erreur technique, veuillez recharger la page');
        return;
    }
    
    const number = numberInput.value.trim();
    const amount = parseInt(amountInput.value);
    const ticketType = typeSelect.value;
    
    console.log('Adding:', { number, amount, ticketType });
    
    if (!number) {
        alert('Entrez un numéro');
        return;
    }
    
    // Valider selon le type de jeu
    let isValid = false;
    let expectedLength = 0;
    
    switch(ticketType) {
        case 'borlette':
            expectedLength = 2;
            if (number.length === 2 && /^\d{2}$/.test(number)) {
                isValid = true;
            } else {
                alert('Pour Borlette (Boul), entrez un numéro de 00 à 99');
            }
            break;
        case 'lotto3':
            expectedLength = 3;
            if (number.length === 3 && /^\d{3}$/.test(number)) {
                isValid = true;
            } else {
                alert('Pour Lotto 3, entrez un numéro de 000 à 999');
            }
            break;
        case 'mariage':
            expectedLength = 4;
            if (number.length === 4 && /^\d{4}$/.test(number)) {
                isValid = true;
            } else {
                alert('Pour Mariage, entrez 4 chiffres (ex: 0335 pour 03-35)');
            }
            break;
        case 'lotto4':
            expectedLength = 4;
            if (number.length === 4 && /^\d{4}$/.test(number)) {
                isValid = true;
            } else {
                alert('Pour Lotto 4, entrez 4 chiffres (ex: 0335 pour 03-35)');
            }
            break;
        case 'lotto5':
            expectedLength = 5;
            if (number.length === 5 && /^\d{5}$/.test(number)) {
                isValid = true;
            } else {
                alert('Pour Lotto 5, entrez 5 chiffres (ex: 70003 pour 700-03)');
            }
            break;
        default:
            alert('Type de jeu invalide');
            return;
    }
    
    if (!isValid) return;
    
    if (isNaN(amount) || amount < 10) {
        alert('Montant minimum: 10 GDS');
        return;
    }
    
    const drawingName = document.getElementById('drawingName').value;
    
    // Vérifier les numéros bloqués
    try {
        const blockedNumbers = await getBlockedNumbers(drawingName);
        const paddedNumber = number.padStart(expectedLength, '0');
        if (blockedNumbers.includes(paddedNumber)) {
            alert(`⚠️ Le numéro ${number} est bloqué pour ce tirage. Contactez l'administrateur.`);
            return;
        }
    } catch (e) {
        console.error('Erreur vérification blocage:', e);
    }
    
    // Vérifier la limite de vente de l'agent
    if (currentUser && currentUser.sale_limit > 0) {
        const stats = await getAgentStats(currentUser.id);
        if ((stats.totalSales || 0) + amount > currentUser.sale_limit) {
            alert(`⚠️ Vous dépassez votre limite de vente (${currentUser.sale_limit.toLocaleString()} GDS). Vente impossible.`);
            return;
        }
    }
    
    // Vérifier la limite de paiement de l'agent
    if (currentUser && currentUser.pay_limit > 0 && amount > currentUser.pay_limit) {
        alert(`⚠️ Le montant (${amount.toLocaleString()} GDS) dépasse votre limite de paiement (${currentUser.pay_limit.toLocaleString()} GDS).`);
        return;
    }
    
    // Obtenir le libellé du type de jeu
    let typeLabel = '';
    switch(ticketType) {
        case 'borlette': typeLabel = 'Borlette'; break;
        case 'lotto3': typeLabel = 'Lotto 3'; break;
        case 'mariage': typeLabel = 'Mariage'; break;
        case 'lotto4': typeLabel = 'Lotto 4'; break;
        case 'lotto5': typeLabel = 'Lotto 5'; break;
        default: typeLabel = ticketType;
    }
    
    currentItems.push({
        number: number.padStart(expectedLength, '0'),
        amount: amount,
        ticketType: ticketType,
        typeLabel: typeLabel
    });
    
    console.log('Current items:', currentItems);
    
    updateItemsDisplay();
    numberInput.value = '';
    amountInput.value = '10';
    
    // Réinitialiser l'affichage du clavier via la fonction exposée
    if (typeof window.resetCurrentNumber === 'function') {
        window.resetCurrentNumber();
    }
}

window.addNumber = addNumber;

function updateItemsDisplay() {
    const container = document.getElementById('itemsList');
    const total = currentItems.reduce((sum, item) => sum + item.amount, 0);
    
    if (!container) return;
    
    if (currentItems.length === 0) {
        container.innerHTML = '<p style="color:#999; text-align:center;">Aucun numéro sélectionné</p>';
    } else {
        container.innerHTML = currentItems.map((item, index) => {
            return `
                <div class="item-row" style="animation: pop 0.2s ease;">
                    <span><strong>${item.number}</strong> <small>(${item.typeLabel})</small></span>
                    <span>${item.amount.toLocaleString()} GDS</span>
                    <button class="remove-item" data-index="${index}">✖</button>
                </div>
            `;
        }).join('');
        
        // Ajouter les événements de suppression
        document.querySelectorAll('.remove-item').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const index = parseInt(btn.dataset.index);
                currentItems.splice(index, 1);
                updateItemsDisplay();
            });
        });
    }
    
    const totalAmountSpan = document.getElementById('totalAmount');
    if (totalAmountSpan) {
        totalAmountSpan.textContent = total.toLocaleString() + ' GDS';
    }
}

window.removeItem = function(index) {
    currentItems.splice(index, 1);
    updateItemsDisplay();
};

function clearItems() {
    if (currentItems.length > 0 && confirm('Voulez-vous vraiment annuler cette vente ?')) {
        currentItems = [];
        updateItemsDisplay();
    }
}

window.clearItems = clearItems;

// ==================== IMPRESSION TICKET ====================

async function printTicket() {
    console.log('printTicket called');
    
    if (!currentUser) {
        alert('Session expirée, veuillez vous reconnecter');
        agentLogout();
        return;
    }
    
    if (currentItems.length === 0) {
        alert('Ajoutez au moins un numéro');
        return;
    }
    
    const drawingName = document.getElementById('drawingName').value;
    const notes = document.getElementById('ticketNotes').value;
    const total = currentItems.reduce((sum, item) => sum + item.amount, 0);
    
    // Vérifier la limite de tirage
    try {
        const limits = await getBallLimits();
        const limit = limits.find(l => l.drawing_name === drawingName);
        if (limit && total > limit.limit_amount) {
            alert(`⚠️ Le montant total (${total} GDS) dépasse la limite de ${limit.limit_amount} GDS pour ce tirage.`);
            return;
        }
    } catch (e) {
        console.error('Erreur vérification limite:', e);
    }
    
    // Vérifier à nouveau la limite de vente
    if (currentUser.sale_limit > 0) {
        const stats = await getAgentStats(currentUser.id);
        if ((stats.totalSales || 0) + total > currentUser.sale_limit) {
            alert(`⚠️ Vous dépassez votre limite de vente (${currentUser.sale_limit.toLocaleString()} GDS). Vente impossible.`);
            return;
        }
    }
    
    try {
        const ticketData = {
            id: generateTicketId(),
            agent_id: currentUser.id,
            agent_name: currentUser.agent_name || currentUser.name,
            zone: currentUser.zone,
            items: JSON.stringify(currentItems),
            total_amount: total,
            drawing_name: drawingName,
            notes: notes,
            date: new Date().toISOString(),
            is_winner: false,
            win_amount: 0,
            is_cancelled: false,
            paid: false
        };
        
        console.log('Creating ticket:', ticketData);
        
        const ticket = await createTicket(ticketData);
        
        const ticketSummary = `
╔═══════════════════════════════════╗
║         BORLETTE EXPRESS          ║
╠═══════════════════════════════════╣
║ TICKET #${ticket.id}
║ Date: ${new Date().toLocaleString()}
║ Tirage: ${drawingName}
╠═══════════════════════════════════╣
${currentItems.map(i => `║ ${i.number.padEnd(10)} (${i.typeLabel.padEnd(8)}) : ${i.amount.toLocaleString().padStart(8)} GDS`).join('\n')}
╠═══════════════════════════════════╣
║ TOTAL: ${total.toLocaleString().padStart(38)} GDS
${notes ? `║ Notes: ${notes}\n` : ''}
╚═══════════════════════════════════╝
        `;
        
        alert(ticketSummary);
        
        currentItems = [];
        updateItemsDisplay();
        document.getElementById('ticketNotes').value = '';
        
        await loadAgentStats();
        await loadTickets();
        
    } catch (error) {
        console.error('Erreur vente:', error);
        alert('Erreur lors de la vente du ticket: ' + error.message);
    }
}

window.printTicket = printTicket;

// ==================== ANNULATION TICKET ====================

async function cancelTicketFunction() {
    const ticketId = document.getElementById('cancelTicketId').value.trim();
    const reason = document.getElementById('cancelReason').value.trim() || 'Annulation client';
    const resultDiv = document.getElementById('cancelResult');
    
    if (!ticketId) {
        alert('Entrez le numéro du ticket à annuler');
        return;
    }
    
    if (!currentUser) {
        alert('Session expirée');
        agentLogout();
        return;
    }
    
    try {
        // Utiliser cancelTicketAPI au lieu de cancelTicket pour éviter le conflit
        const result = await cancelTicketAPI(ticketId, currentUser.id, reason, false);
        
        if (resultDiv) {
            resultDiv.className = 'cancel-result success';
            resultDiv.innerHTML = `✅ ${result.message || 'Ticket annulé avec succès'}`;
            resultDiv.style.display = 'block';
            
            setTimeout(() => {
                resultDiv.style.display = 'none';
                resultDiv.className = 'cancel-result';
            }, 3000);
        }
        
        document.getElementById('cancelTicketId').value = '';
        document.getElementById('cancelReason').value = '';
        
        await loadAgentStats();
        await loadTickets();
        
    } catch (error) {
        console.error('Erreur annulation:', error);
        if (resultDiv) {
            resultDiv.className = 'cancel-result error';
            resultDiv.innerHTML = `❌ ${error.message}`;
            resultDiv.style.display = 'block';
            
            setTimeout(() => {
                resultDiv.style.display = 'none';
                resultDiv.className = 'cancel-result';
            }, 3000);
        }
    }
}

// Exporter la fonction avec un nom différent pour éviter le conflit
window.cancelTicket = cancelTicketFunction;

// ==================== STATISTIQUES ====================

async function loadAgentStats() {
    if (!currentUser) return;
    
    try {
        const stats = await getAgentStats(currentUser.id);
        
        const statSales = document.getElementById('statSales');
        const statWins = document.getElementById('statWins');
        const statProfit = document.getElementById('statProfit');
        const statCommission = document.getElementById('statCommission');
        
        if (statSales) statSales.textContent = (stats.totalSales || 0).toLocaleString() + ' GDS';
        if (statWins) statWins.textContent = (stats.totalWins || 0).toLocaleString() + ' GDS';
        if (statProfit) statProfit.textContent = (stats.netProfit || 0).toLocaleString() + ' GDS';
        if (statCommission) statCommission.textContent = (stats.commission || 0).toLocaleString() + ' GDS';
        
    } catch (error) {
        console.error('Erreur chargement stats:', error);
    }
}

window.loadAgentStats = loadAgentStats;

// ==================== LISTE DES TICKETS ====================

async function loadTickets() {
    if (!currentUser) return;
    
    try {
        let tickets = await getAgentTickets(currentUser.id);
        
        if (currentTicketTab === 'winners') {
            tickets = tickets.filter(t => t.is_winner && !t.is_cancelled);
        } else if (currentTicketTab === 'cancelled') {
            tickets = tickets.filter(t => t.is_cancelled);
        } else {
            tickets = tickets.filter(t => !t.is_cancelled);
        }
        
        displayTickets(tickets);
    } catch (error) {
        console.error('Erreur chargement tickets:', error);
    }
}

window.loadTickets = loadTickets;

function displayTickets(tickets) {
    const container = document.getElementById('ticketsList');
    if (!container) return;
    
    if (tickets.length === 0) {
        container.innerHTML = '<p style="text-align:center;color:#999;">Aucun ticket trouvé</p>';
        return;
    }
    
    container.innerHTML = tickets.map(t => {
        let statusClass = '';
        let statusBadge = '';
        
        if (t.is_cancelled) {
            statusClass = 'cancelled';
            statusBadge = '<span class="cancelled-badge">🗑️ ANNULÉ</span>';
        } else if (t.is_winner && !t.paid) {
            statusClass = 'winner';
            statusBadge = `<span class="winner-badge">🎉 GAGNANT ! ${(t.win_amount || 0).toLocaleString()} GDS À RECEVOIR 🎉</span>`;
        } else if (t.is_winner && t.paid) {
            statusClass = 'winner';
            statusBadge = `<span class="winner-badge">🏆 GAGNANT PAYÉ : ${(t.win_amount || 0).toLocaleString()} GDS 🏆</span>`;
        }
        
        let itemsList = '';
        try {
            const items = typeof t.items === 'string' ? JSON.parse(t.items) : t.items;
            if (Array.isArray(items)) {
                itemsList = items.map(item => {
                    let typeLabel = item.typeLabel || (item.ticketType === 'borlette' ? 'Borlette' : (item.ticketType === 'lotto3' ? 'Lotto 3' : (item.ticketType === 'mariage' ? 'Mariage' : (item.ticketType === 'lotto4' ? 'Lotto 4' : 'Lotto 5'))));
                    return `<div>${item.number} (${typeLabel}) : ${item.amount.toLocaleString()} GDS</div>`;
                }).join('');
            } else {
                itemsList = `<div>Numéro: ${t.number || 'N/A'} : ${(t.amount || 0).toLocaleString()} GDS</div>`;
            }
        } catch (e) {
            itemsList = `<div>Erreur lecture ticket</div>`;
        }
        
        return `
            <div class="ticket-item ${statusClass}">
                <strong>🎫 ${t.id}</strong><br>
                ${itemsList}
                <strong>Total: ${(t.total_amount || 0).toLocaleString()} GDS</strong><br>
                📅 Tirage: ${t.drawing_name}<br>
                🕐 Date: ${new Date(t.date).toLocaleString()}
                ${t.notes ? `<br>📝 Notes: ${t.notes}` : ''}
                ${statusBadge}
                ${t.is_cancelled && t.cancel_reason ? `<br><small>❌ Annulé: ${t.cancel_reason}</small>` : ''}
                ${t.cancelled_at ? `<br><small>🗓️ Annulé le: ${new Date(t.cancelled_at).toLocaleString()}</small>` : ''}
            </div>
        `;
    }).join('');
}

function showTicketTab(tab) {
    currentTicketTab = tab;
    loadTickets();
}

window.showTicketTab = showTicketTab;

// ==================== FONCTION POUR LE CLAVIER NUMÉRIQUE ====================

window.addNumberWithValues = function(number, amount, type) {
    console.log('addNumberWithValues called:', { number, amount, type });
    
    // Sauvegarder les valeurs originales
    const originalNumber = document.getElementById('inputNumber').value;
    const originalAmount = document.getElementById('inputAmount').value;
    const originalType = document.getElementById('inputType').value;
    
    // Définir les nouvelles valeurs
    document.getElementById('inputNumber').value = number;
    document.getElementById('inputAmount').value = amount;
    document.getElementById('inputType').value = type;
    
    // Appeler la fonction addNumber existante
    if (typeof addNumber === 'function') {
        addNumber();
    } else {
        console.error('addNumber function not found');
        alert('Erreur technique, veuillez recharger la page');
    }
    
    // Restaurer les valeurs originales
    document.getElementById('inputNumber').value = originalNumber;
    document.getElementById('inputAmount').value = originalAmount;
    document.getElementById('inputType').value = originalType;
    
    // Réinitialiser l'affichage du clavier via la fonction exposée
    if (typeof window.resetCurrentNumber === 'function') {
        window.resetCurrentNumber();
    }
};

// ==================== EXPORTS GLOBAUX ====================
window.addNumber = addNumber;
window.removeItem = removeItem;
window.clearItems = clearItems;
window.printTicket = printTicket;
window.cancelTicket = cancelTicketFunction;  // Utiliser le nouveau nom
window.showTicketTab = showTicketTab;
window.agentLogout = agentLogout;
window.loadAgentStats = loadAgentStats;
window.loadTickets = loadTickets;