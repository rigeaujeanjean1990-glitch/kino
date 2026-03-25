// js/supabase-client.js
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.47.0';

const SUPABASE_URL = 'https://hahacnggxqyltetoyvbu.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhhaGFjbmdneHF5bHRldG95dmJ1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQxMTYxNjcsImV4cCI6MjA4OTY5MjE2N30.OgD2g4tLfsLVz3rrJfbGfge6UQ9GmfFX0C-TR7612Eg';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Test de connexion
export async function testConnection() {
    try {
        const { data, error } = await supabase.from('agents').select('count').limit(1);
        if (error) {
            console.error('Erreur de connexion Supabase:', error);
            return false;
        }
        console.log('✅ Connexion Supabase réussie!');
        return true;
    } catch (e) {
        console.error('Erreur test connexion:', e);
        return false;
    }
}

// Fonctions d'authentification
export async function loginUser(username, password) {
    try {
        const { data, error } = await supabase
            .from('agents')
            .select('*')
            .eq('username', username)
            .eq('password', password)
            .maybeSingle();
        
        if (error) {
            console.error('Erreur login:', error);
            throw error;
        }
        console.log('Résultat login:', data);
        return data;
    } catch (e) {
        console.error('Exception login:', e);
        throw e;
    }
}

// Fonctions pour les agents
export async function getAgents() {
    const { data, error } = await supabase
        .from('agents')
        .select('*')
        .eq('is_admin', false)
        .order('id');
    
    if (error) throw error;
    return data || [];
}

export async function createAgent(agentData) {
    const { data, error } = await supabase
        .from('agents')
        .insert([agentData])
        .select()
        .single();
    
    if (error) throw error;
    return data;
}

export async function updateAgentBlock(agentId, isBlocked) {
    const { data, error } = await supabase
        .from('agents')
        .update({ is_blocked: isBlocked })
        .eq('id', agentId)
        .select()
        .single();
    
    if (error) throw error;
    return data;
}

// Fonctions pour les tickets
export async function getAllTickets() {
    const { data, error } = await supabase
        .from('tickets')
        .select('*')
        .order('date', { ascending: false });
    
    if (error) throw error;
    return data || [];
}

export async function createTicket(ticketData) {
    const { data, error } = await supabase
        .from('tickets')
        .insert([ticketData])
        .select()
        .single();
    
    if (error) throw error;
    return data;
}

export async function getAgentTickets(agentId) {
    const { data, error } = await supabase
        .from('tickets')
        .select('*')
        .eq('agent_id', agentId)
        .order('date', { ascending: false });
    
    if (error) throw error;
    return data || [];
}

export async function cancelTicket(ticketId, agentId, reason, isAdmin = false) {
    const { data, error } = await supabase
        .rpc('cancel_ticket', {
            p_ticket_id: ticketId,
            p_agent_id: agentId,
            p_reason: reason,
            p_is_admin: isAdmin
        });
    
    if (error) throw error;
    return data;
}

// Fonctions pour les comptes
export async function getSystemAccounts() {
    const { data, error } = await supabase
        .from('system_accounts')
        .select('*')
        .order('code');
    
    if (error) throw error;
    return data || [];
}

export async function createSystemAccount(accountData) {
    const { data, error } = await supabase
        .from('system_accounts')
        .insert([accountData])
        .select()
        .single();
    
    if (error) throw error;
    return data;
}

export async function transferMoney(sourceAccount, destAccount, amount, reason) {
    const { data, error } = await supabase
        .rpc('transfer_money', {
            p_source: sourceAccount,
            p_dest: destAccount,
            p_amount: amount,
            p_reason: reason
        });
    
    if (error) throw error;
    return data;
}

// Fonctions pour les tirages
export async function getDrawings() {
    const { data, error } = await supabase
        .from('drawings')
        .select('*')
        .order('date', { ascending: false });
    
    if (error) throw error;
    return data || [];
}

export async function saveDrawing(drawingData) {
    const { data, error } = await supabase
        .from('drawings')
        .insert([drawingData])
        .select()
        .single();
    
    if (error) throw error;
    return data;
}

// Fonctions pour les limites
export async function getBallLimits() {
    const { data, error } = await supabase
        .from('ball_limits')
        .select('*')
        .order('drawing_name');
    
    if (error) {
        console.error('Erreur chargement limites:', error);
        return [];
    }
    return data || [];
}

export async function saveBallLimit(drawingName, limitAmount) {
    const { data: existing } = await supabase
        .from('ball_limits')
        .select('id')
        .eq('drawing_name', drawingName)
        .maybeSingle();
    
    let result;
    if (existing) {
        const { data, error } = await supabase
            .from('ball_limits')
            .update({ limit_amount: limitAmount })
            .eq('drawing_name', drawingName)
            .select()
            .single();
        
        if (error) throw error;
        result = data;
    } else {
        const { data, error } = await supabase
            .from('ball_limits')
            .insert([{ drawing_name: drawingName, limit_amount: limitAmount }])
            .select()
            .single();
        
        if (error) throw error;
        result = data;
    }
    
    return result;
}

// Fonctions pour les numéros bloqués
export async function getBlockedNumbers(drawingName) {
    const { data, error } = await supabase
        .from('blocked_numbers')
        .select('numbers')
        .eq('drawing_name', drawingName)
        .maybeSingle();
    
    if (error) return [];
    return data?.numbers || [];
}

export async function saveBlockedNumbers(drawingName, numberType, numbers) {
    const numbersArray = Array.isArray(numbers) ? numbers : numbers.split(',').map(n => n.trim());
    
    const { data, error } = await supabase
        .from('blocked_numbers')
        .upsert({
            drawing_name: drawingName,
            number_type: numberType,
            numbers: numbersArray,
            updated_at: new Date().toISOString()
        })
        .select()
        .single();
    
    if (error) throw error;
    return data;
}

// Fonctions pour les paramètres
export async function getSettings() {
    const { data, error } = await supabase
        .from('settings')
        .select('*');
    
    if (error) return {};
    
    const settings = {};
    if (data) {
        data.forEach(item => {
            settings[item.key] = item.value;
        });
    }
    return settings;
}

export async function saveSettings(settingsData) {
    const updates = Object.entries(settingsData).map(([key, value]) => ({
        key: key,
        value: String(value)
    }));
    
    const { data, error } = await supabase
        .from('settings')
        .upsert(updates)
        .select();
    
    if (error) throw error;
    return data;
}

// Fonctions pour les permissions
export async function getUserPermissions(username) {
    const { data, error } = await supabase
        .from('user_permissions')
        .select('permissions, role')
        .eq('username', username)
        .maybeSingle();
    
    if (error) return { permissions: [], role: null };
    return data || { permissions: [], role: null };
}

export async function saveUserPermissions(username, permissions, role) {
    const { data, error } = await supabase
        .from('user_permissions')
        .upsert({
            username: username,
            permissions: permissions,
            role: role,
            updated_at: new Date().toISOString()
        })
        .select()
        .single();
    
    if (error) throw error;
    return data;
}

// Statistiques
export async function getAgentStats(agentId) {
    const { data: tickets, error: ticketsError } = await supabase
        .from('tickets')
        .select('total_amount, win_amount, is_winner, paid')
        .eq('agent_id', agentId);
    
    if (ticketsError) throw ticketsError;
    
    const { data: agent, error: agentError } = await supabase
        .from('agents')
        .select('total_sales, commission')
        .eq('id', agentId)
        .single();
    
    if (agentError) throw agentError;
    
    const totalSales = agent?.total_sales || 0;
    const totalWins = (tickets || []).filter(t => t.is_winner && t.paid).reduce((sum, t) => sum + (t.win_amount || 0), 0);
    const netProfit = totalSales - totalWins;
    const commission = agent?.commission || 0;
    
    return { totalSales, totalWins, netProfit, commission };
}

export async function getStats() {
    const { data: tickets, error: ticketsError } = await supabase
        .from('tickets')
        .select('total_amount, win_amount, is_winner, paid');
    
    if (ticketsError) throw ticketsError;
    
    const { data: agents, error: agentsError } = await supabase
        .from('agents')
        .select('commission')
        .eq('type', 'seller');
    
    if (agentsError) throw agentsError;
    
    const totalSales = (tickets || []).reduce((sum, t) => sum + (t.total_amount || 0), 0);
    const totalWins = (tickets || []).filter(t => t.is_winner && t.paid).reduce((sum, t) => sum + (t.win_amount || 0), 0);
    const totalCommission = (agents || []).reduce((sum, a) => sum + (a.commission || 0), 0);
    
    return { totalSales, totalWins, totalCommission, netProfit: totalSales - totalWins - totalCommission };
}

// ==================== FONCTIONS POUR LA LOGIQUE DE PAIEMENT ====================

// Récupérer la configuration de paiement
export async function getPaymentConfig() {
    const { data, error } = await supabase
        .from('payment_config')
        .select('*')
        .order('id');
    
    if (error) {
        console.error('Erreur chargement config paiement:', error);
        return [];
    }
    return data || [];
}

// Sauvegarder la configuration de paiement
export async function savePaymentConfig(configData) {
    const updates = configData.map(config => ({
        id: config.id,
        type: config.type,
        pattern: config.pattern,
        multiplier: config.multiplier,
        is_active: config.is_active,
        description: config.description,
        updated_at: new Date().toISOString()
    }));
    
    const { data, error } = await supabase
        .from('payment_config')
        .upsert(updates)
        .select();
    
    if (error) throw error;
    return data;
}

// Calculer le gain d'un ticket selon la logique
export async function calculateWinAmount(ticketItems, winningNumber) {
    const config = await getPaymentConfig();
    const activeConfigs = config.filter(c => c.is_active);
    
    let totalWin = 0;
    let winDetails = [];
    
    for (const item of ticketItems) {
        const number = item.number;
        const amount = item.amount;
        const ticketType = item.ticketType;
        
        const parts = winningNumber.split('-');
        const abc = parts[0];
        const de = parts[1];
        const fg = parts[2];
        
        for (const config of activeConfigs) {
            let winAmount = 0;
            let matched = false;
            
            switch (config.type) {
                case 'borlette_ab':
                    if (ticketType === 'simple' && number === abc.slice(1, 3)) {
                        winAmount = amount * config.multiplier;
                        matched = true;
                    }
                    break;
                case 'borlette_de':
                    if (ticketType === 'simple' && number === de) {
                        winAmount = amount * config.multiplier;
                        matched = true;
                    }
                    break;
                case 'borlette_fg':
                    if (ticketType === 'simple' && number === fg) {
                        winAmount = amount * config.multiplier;
                        matched = true;
                    }
                    break;
                case 'mariage_bc_de':
                    if (ticketType === 'three' && (number === abc.slice(1, 3) + de || number === de + abc.slice(1, 3))) {
                        winAmount = amount * config.multiplier;
                        matched = true;
                    }
                    break;
                case 'lotto3':
                    if (ticketType === 'three' && number === abc) {
                        winAmount = amount * config.multiplier;
                        matched = true;
                    }
                    break;
                case 'lotto4_principal':
                    if (ticketType === 'five' && number === de + fg) {
                        winAmount = amount * config.multiplier;
                        matched = true;
                    }
                    break;
                case 'lotto4_bc_de':
                    if (ticketType === 'five' && number === abc.slice(1, 3) + de) {
                        winAmount = amount * config.multiplier;
                        matched = true;
                    }
                    break;
                case 'lotto4_bc_fg':
                    if (ticketType === 'five' && number === abc.slice(1, 3) + fg) {
                        winAmount = amount * config.multiplier;
                        matched = true;
                    }
                    break;
                case 'lotto5_principal':
                    if (ticketType === 'five' && number === abc + de) {
                        winAmount = amount * config.multiplier;
                        matched = true;
                    }
                    break;
                case 'lotto5_abc_fg':
                    if (ticketType === 'five' && number === abc + fg) {
                        winAmount = amount * config.multiplier;
                        matched = true;
                    }
                    break;
                case 'lotto5_cde_fg':
                    if (ticketType === 'five' && number === abc.slice(1, 4) + fg) {
                        winAmount = amount * config.multiplier;
                        matched = true;
                    }
                    break;
            }
            
            if (matched && winAmount > 0) {
                totalWin += winAmount;
                winDetails.push({
                    number: item.number,
                    amount: item.amount,
                    type: config.type,
                    multiplier: config.multiplier,
                    win: winAmount
                });
            }
        }
    }
    
    return { totalWin, winDetails };
}

// Calculer les gains pour tous les tickets d'un tirage
export async function calculateWinnersForDrawing(drawingName, winningNumber) {
    const { data: tickets, error } = await supabase
        .from('tickets')
        .select('*')
        .eq('drawing_name', drawingName)
        .eq('is_cancelled', false);
    
    if (error) throw error;
    
    const results = [];
    
    for (const ticket of tickets) {
        let items = [];
        try {
            items = typeof ticket.items === 'string' ? JSON.parse(ticket.items) : ticket.items;
        } catch(e) {
            continue;
        }
        
        const { totalWin, winDetails } = await calculateWinAmount(items, winningNumber);
        
        if (totalWin > 0) {
            await supabase
                .from('tickets')
                .update({
                    is_winner: true,
                    win_amount: totalWin,
                    win_details: winDetails
                })
                .eq('id', ticket.id);
            
            results.push({
                ticketId: ticket.id,
                agent: ticket.agent_name,
                amount: ticket.total_amount,
                winAmount: totalWin,
                details: winDetails
            });
        }
    }
    
    return results;
}

// js/supabase-client.js - Ajouter à la fin du fichier

// ==================== FONCTIONS MANQUANTES ====================

// Récupérer les transactions par compte
export async function getTransactionsByAccount(accountCode, startDate, endDate) {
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
    
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
}

// Sauvegarder les paramètres de paiement par zone
export async function savePaymentZonePercentage(zone, date, percentage, updatedBy) {
    const { data, error } = await supabase
        .from('payment_percentages')
        .upsert({
            zone: zone,
            date: date,
            percentage: percentage,
            updated_at: new Date().toISOString(),
            updated_by: updatedBy
        })
        .select();
    
    if (error) throw error;
    return data;
}

// Récupérer les pourcentages de paiement par zone
export async function getPaymentZonePercentages(zone, date) {
    let query = supabase
        .from('payment_percentages')
        .select('*');
    
    if (zone) {
        query = query.eq('zone', zone);
    }
    if (date) {
        query = query.eq('date', date);
    }
    
    const { data, error } = await query.order('date', { ascending: false });
    if (error) throw error;
    return data || [];
}

// Enregistrer un paiement de commission
export async function saveCommissionPayment(period, startDate, endDate, totalAmount, agentsCount, paidBy) {
    const { data, error } = await supabase
        .from('commission_payments')
        .insert([{
            period: period,
            start_date: startDate,
            end_date: endDate,
            total_amount: totalAmount,
            agents_count: agentsCount,
            paid_at: new Date().toISOString(),
            paid_by: paidBy
        }])
        .select();
    
    if (error) throw error;
    return data;
}

// Récupérer l'historique des paiements de commissions
export async function getCommissionPaymentsHistory(limit = 20) {
    const { data, error } = await supabase
        .from('commission_payments')
        .select('*')
        .order('paid_at', { ascending: false })
        .limit(limit);
    
    if (error) throw error;
    return data || [];
}

// Appeler le test de connexion
testConnection();