import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.38.4'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface SubscriptionRequest {
  action: 'create' | 'cancel' | 'get' | 'update' | 'webhook'
  userId?: string
  planId?: string
  paymentData?: any
  webhookData?: any
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Inicializar cliente Supabase
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      {
        global: {
          headers: { Authorization: req.headers.get('Authorization')! },
        },
      }
    )

    // Parse request body
    const { action, userId, planId, paymentData, webhookData }: SubscriptionRequest = await req.json()

    let response

    switch (action) {
      case 'create':
        response = await createSubscription(supabaseClient, userId!, planId!, paymentData)
        break
      
      case 'cancel':
        response = await cancelSubscription(supabaseClient, userId!)
        break
      
      case 'get':
        response = await getSubscription(supabaseClient, userId!)
        break
      
      case 'update':
        response = await updateSubscription(supabaseClient, userId!, planId!)
        break
      
      case 'webhook':
        response = await handleWebhook(supabaseClient, webhookData)
        break
      
      default:
        throw new Error('Ação inválida')
    }

    return new Response(
      JSON.stringify(response),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    )

  } catch (error) {
    console.error('Erro na Edge Function:', error)
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400,
      }
    )
  }
})

async function createSubscription(supabase: any, userId: string, planId: string, paymentData: any) {
  // Buscar informações do plano
  const { data: plan, error: planError } = await supabase
    .from('subscription_plans')
    .select('*')
    .eq('id', planId)
    .single()

  if (planError) throw new Error('Plano não encontrado')

  // Aqui você integraria com o gateway de pagamento (Stripe, Asaas, etc)
  // Exemplo com placeholder:
  const paymentResponse = await processPayment(paymentData, plan)

  if (!paymentResponse.success) {
    throw new Error('Falha no processamento do pagamento')
  }

  // Calcular data de expiração
  const startDate = new Date()
  const endDate = new Date()
  
  switch (plan.billing_cycle) {
    case 'monthly':
      endDate.setMonth(endDate.getMonth() + 1)
      break
    case 'yearly':
      endDate.setFullYear(endDate.getFullYear() + 1)
      break
    case 'quarterly':
      endDate.setMonth(endDate.getMonth() + 3)
      break
  }

  // Criar assinatura no banco
  const { data: subscription, error: subscriptionError } = await supabase
    .from('subscriptions')
    .insert({
      user_id: userId,
      plan_id: planId,
      status: 'active',
      start_date: startDate.toISOString(),
      end_date: endDate.toISOString(),
      payment_id: paymentResponse.paymentId,
      auto_renew: true,
    })
    .select()
    .single()

  if (subscriptionError) throw subscriptionError

  // Atualizar role do usuário
  await supabase
    .from('user_profiles')
    .update({ subscription_tier: plan.tier })
    .eq('user_id', userId)

  return {
    success: true,
    subscription,
    message: 'Assinatura criada com sucesso',
  }
}

async function cancelSubscription(supabase: any, userId: string) {
  // Buscar assinatura ativa
  const { data: subscription, error } = await supabase
    .from('subscriptions')
    .select('*')
    .eq('user_id', userId)
    .eq('status', 'active')
    .single()

  if (error || !subscription) {
    throw new Error('Nenhuma assinatura ativa encontrada')
  }

  // Cancelar no gateway de pagamento
  await cancelPaymentSubscription(subscription.payment_id)

  // Atualizar status
  const { data: updated, error: updateError } = await supabase
    .from('subscriptions')
    .update({
      status: 'cancelled',
      cancelled_at: new Date().toISOString(),
      auto_renew: false,
    })
    .eq('id', subscription.id)
    .select()
    .single()

  if (updateError) throw updateError

  return {
    success: true,
    message: 'Assinatura cancelada com sucesso',
    subscription: updated,
  }
}

async function getSubscription(supabase: any, userId: string) {
  const { data: subscription, error } = await supabase
    .from('subscriptions')
    .select(`
      *,
      subscription_plans (*)
    `)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .single()

  if (error && error.code !== 'PGRST116') {
    throw error
  }

  // Verificar se a assinatura está expirada
  if (subscription && subscription.status === 'active') {
    const now = new Date()
    const endDate = new Date(subscription.end_date)
    
    if (now > endDate) {
      await supabase
        .from('subscriptions')
        .update({ status: 'expired' })
        .eq('id', subscription.id)
      
      subscription.status = 'expired'
    }
  }

  return {
    success: true,
    subscription: subscription || null,
  }
}

async function updateSubscription(supabase: any, userId: string, newPlanId: string) {
  // Buscar assinatura atual
  const { data: currentSub } = await supabase
    .from('subscriptions')
    .select('*')
    .eq('user_id', userId)
    .eq('status', 'active')
    .single()

  if (!currentSub) {
    throw new Error('Nenhuma assinatura ativa para atualizar')
  }

  // Buscar novo plano
  const { data: newPlan } = await supabase
    .from('subscription_plans')
    .select('*')
    .eq('id', newPlanId)
    .single()

  if (!newPlan) throw new Error('Novo plano não encontrado')

  // Cancelar assinatura antiga
  await cancelPaymentSubscription(currentSub.payment_id)

  // Calcular valor proporcional (se upgrade/downgrade no meio do ciclo)
  // Aqui você implementaria a lógica de crédito proporcional

  // Criar nova assinatura
  const result = await createSubscription(supabase, userId, newPlanId, {})

  return {
    success: true,
    message: 'Plano atualizado com sucesso',
    newSubscription: result.subscription,
  }
}

async function handleWebhook(supabase: any, webhookData: any) {
  // Processar webhooks do gateway de pagamento
  const { event, data } = webhookData

  switch (event) {
    case 'payment.success':
      // Renovar assinatura
      await renewSubscription(supabase, data.subscription_id)
      break
    
    case 'payment.failed':
      // Marcar como pagamento falho
      await markPaymentFailed(supabase, data.subscription_id)
      break
    
    case 'subscription.cancelled':
      // Processar cancelamento
      await processWebhookCancellation(supabase, data.subscription_id)
      break
  }

  return { success: true, message: 'Webhook processado' }
}

// Funções auxiliares de pagamento (integrar com seu gateway)
async function processPayment(paymentData: any, plan: any) {
  // Implementar integração com gateway de pagamento
  // Exemplo: Stripe, Asaas, Mercado Pago, etc
  console.log('Processando pagamento:', paymentData, plan)
  
  return {
    success: true,
    paymentId: 'payment_' + Math.random().toString(36).substr(2, 9),
  }
}

async function cancelPaymentSubscription(paymentId: string) {
  // Cancelar no gateway de pagamento
  console.log('Cancelando assinatura no gateway:', paymentId)
  return true
}

async function renewSubscription(supabase: any, subscriptionId: string) {
  const { data: subscription } = await supabase
    .from('subscriptions')
    .select('*, subscription_plans(*)')
    .eq('id', subscriptionId)
    .single()

  const newEndDate = new Date(subscription.end_date)
  
  switch (subscription.subscription_plans.billing_cycle) {
    case 'monthly':
      newEndDate.setMonth(newEndDate.getMonth() + 1)
      break
    case 'yearly':
      newEndDate.setFullYear(newEndDate.getFullYear() + 1)
      break
  }

  await supabase
    .from('subscriptions')
    .update({
      end_date: newEndDate.toISOString(),
      status: 'active',
    })
    .eq('id', subscriptionId)
}

async function markPaymentFailed(supabase: any, subscriptionId: string) {
  await supabase
    .from('subscriptions')
    .update({ status: 'payment_failed' })
    .eq('id', subscriptionId)
}

async function processWebhookCancellation(supabase: any, subscriptionId: string) {
  await supabase
    .from('subscriptions')
    .update({
      status: 'cancelled',
      cancelled_at: new Date().toISOString(),
    })
    .eq('id', subscriptionId)
}
