import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.38.4'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Classe Asaas Gateway inline (ou importe do arquivo separado)
class AsaasGateway {
  private apiKey: string
  private baseUrl: string

  constructor(apiKey: string, environment: 'production' | 'sandbox' = 'production') {
    this.apiKey = apiKey
    this.baseUrl = environment === 'production' 
      ? 'https://www.asaas.com/api/v3'
      : 'https://sandbox.asaas.com/api/v3'
  }

  private async request(endpoint: string, method: string = 'GET', body?: any) {
    const response = await fetch(`${this.baseUrl}${endpoint}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'access_token': this.apiKey,
      },
      body: body ? JSON.stringify(body) : undefined,
    })

    const data = await response.json()
    if (!response.ok) {
      throw new Error(data.errors?.[0]?.description || 'Erro na requisição Asaas')
    }
    return data
  }

  async createCustomer(customerData: any) {
    return await this.request('/customers', 'POST', customerData)
  }

  async createSubscription(subscriptionData: any) {
    return await this.request('/subscriptions', 'POST', subscriptionData)
  }

  async cancelSubscription(subscriptionId: string) {
    return await this.request(`/subscriptions/${subscriptionId}`, 'DELETE')
  }

  async getPayment(paymentId: string) {
    return await this.request(`/payments/${paymentId}`)
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      {
        global: {
          headers: { Authorization: req.headers.get('Authorization')! },
        },
      }
    )

    // Inicializar Asaas Gateway
    const asaasApiKey = Deno.env.get('ASAAS_API_KEY') ?? ''
    const asaasEnv = (Deno.env.get('ASAAS_ENVIRONMENT') ?? 'sandbox') as 'production' | 'sandbox'
    const asaas = new AsaasGateway(asaasApiKey, asaasEnv)

    const body = await req.json()
    const { action, userId, planId, paymentData, webhookData } = body

    let response

    switch (action) {
      case 'create':
        response = await createSubscription(supabaseClient, asaas, userId, planId, paymentData)
        break
      
      case 'cancel':
        response = await cancelSubscription(supabaseClient, asaas, userId)
        break
      
      case 'get':
        response = await getSubscription(supabaseClient, userId)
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
    console.error('Erro:', error)
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400,
      }
    )
  }
})

async function createSubscription(
  supabase: any,
  asaas: AsaasGateway,
  userId: string,
  planId: string,
  paymentData: any
) {
  // 1. Buscar dados do usuário
  const { data: user } = await supabase.auth.admin.getUserById(userId)
  const { data: profile } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('user_id', userId)
    .single()

  // 2. Buscar plano
  const { data: plan } = await supabase
    .from('subscription_plans')
    .select('*')
    .eq('id', planId)
    .single()

  if (!plan) throw new Error('Plano não encontrado')

  // 3. Criar cliente no Asaas (se não existir)
  let asaasCustomer
  try {
    asaasCustomer = await asaas.createCustomer({
      name: paymentData.customerName || user.email,
      email: user.email,
      cpfCnpj: paymentData.cpfCnpj,
      phone: paymentData.phone,
      mobilePhone: paymentData.mobilePhone,
      postalCode: paymentData.postalCode,
      address: paymentData.address,
      addressNumber: paymentData.addressNumber,
      province: paymentData.province,
    })
  } catch (error) {
    console.error('Erro ao criar cliente Asaas:', error)
    throw new Error('Falha ao criar cliente no sistema de pagamentos')
  }

  // 4. Determinar ciclo de cobrança
  let cycle: 'MONTHLY' | 'QUARTERLY' | 'YEARLY'
  switch (plan.billing_cycle) {
    case 'monthly':
      cycle = 'MONTHLY'
      break
    case 'quarterly':
      cycle = 'QUARTERLY'
      break
    case 'yearly':
      cycle = 'YEARLY'
      break
    default:
      cycle = 'MONTHLY'
  }

  // 5. Criar assinatura no Asaas
  let asaasSubscription
  try {
    const subscriptionData: any = {
      customer: asaasCustomer.id,
      billingType: paymentData.billingType || 'CREDIT_CARD',
      value: plan.price,
      nextDueDate: new Date().toISOString().split('T')[0],
      cycle,
      description: `Assinatura ${plan.name}`,
    }

    // Se for cartão de crédito, adicionar informações
    if (paymentData.billingType === 'CREDIT_CARD' && paymentData.creditCard) {
      subscriptionData.creditCard = paymentData.creditCard
      subscriptionData.creditCardHolderInfo = {
        name: paymentData.customerName,
        email: user.email,
        cpfCnpj: paymentData.cpfCnpj,
        postalCode: paymentData.postalCode,
        addressNumber: paymentData.addressNumber,
        phone: paymentData.phone,
      }
    }

    asaasSubscription = await asaas.createSubscription(subscriptionData)
  } catch (error) {
    console.error('Erro ao criar assinatura Asaas:', error)
    throw new Error('Falha ao criar assinatura no sistema de pagamentos')
  }

  // 6. Calcular datas
  const startDate = new Date()
  const endDate = new Date()
  
  switch (cycle) {
    case 'MONTHLY':
      endDate.setMonth(endDate.getMonth() + 1)
      break
    case 'QUARTERLY':
      endDate.setMonth(endDate.getMonth() + 3)
      break
    case 'YEARLY':
      endDate.setFullYear(endDate.getFullYear() + 1)
      break
  }

  // 7. Criar registro no banco
  const { data: subscription, error: subscriptionError } = await supabase
    .from('subscriptions')
    .insert({
      user_id: userId,
      plan_id: planId,
      status: 'active',
      start_date: startDate.toISOString(),
      end_date: endDate.toISOString(),
      payment_id: asaasSubscription.id,
      auto_renew: true,
    })
    .select()
    .single()

  if (subscriptionError) throw subscriptionError

  // 8. Registrar pagamento inicial
  await supabase
    .from('payment_history')
    .insert({
      subscription_id: subscription.id,
      user_id: userId,
      amount: plan.price,
      currency: plan.currency,
      status: 'pending',
      payment_method: paymentData.billingType,
      payment_id: asaasSubscription.id,
    })

  // 9. Atualizar perfil do usuário
  await supabase
    .from('user_profiles')
    .update({ subscription_tier: plan.tier })
    .eq('user_id', userId)

  return {
    success: true,
    subscription,
    asaasSubscription,
    message: 'Assinatura criada com sucesso',
  }
}

async function cancelSubscription(supabase: any, asaas: AsaasGateway, userId: string) {
  const { data: subscription } = await supabase
    .from('subscriptions')
    .select('*')
    .eq('user_id', userId)
    .eq('status', 'active')
    .single()

  if (!subscription) {
    throw new Error('Nenhuma assinatura ativa encontrada')
  }

  // Cancelar no Asaas
  try {
    await asaas.cancelSubscription(subscription.payment_id)
  } catch (error) {
    console.error('Erro ao cancelar no Asaas:', error)
  }

  // Atualizar no banco
  const { data: updated } = await supabase
    .from('subscriptions')
    .update({
      status: 'cancelled',
      cancelled_at: new Date().toISOString(),
      auto_renew: false,
    })
    .eq('id', subscription.id)
    .select()
    .single()

  // Atualizar tier do usuário
  await supabase
    .from('user_profiles')
    .update({ subscription_tier: 'free' })
    .eq('user_id', userId)

  return {
    success: true,
    message: 'Assinatura cancelada',
    subscription: updated,
  }
}

async function getSubscription(supabase: any, userId: string) {
  const { data: subscription } = await supabase
    .from('subscriptions')
    .select(`
      *,
      subscription_plans (*)
    `)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .single()

  return {
    success: true,
    subscription: subscription || null,
  }
}

async function handleWebhook(supabase: any, webhookData: any) {
  const event = webhookData.event

  switch (event) {
    case 'PAYMENT_RECEIVED':
      await processPaymentReceived(supabase, webhookData.payment)
      break
    
    case 'PAYMENT_CONFIRMED':
      await processPaymentConfirmed(supabase, webhookData.payment)
      break
    
    case 'PAYMENT_OVERDUE':
      await processPaymentOverdue(supabase, webhookData.payment)
      break
  }

  return { success: true, message: 'Webhook processado' }
}

async function processPaymentReceived(supabase: any, payment: any) {
  await supabase
    .from('payment_history')
    .update({ status: 'completed' })
    .eq('payment_id', payment.subscription)
}

async function processPaymentConfirmed(supabase: any, payment: any) {
  const { data: subscription } = await supabase
    .from('subscriptions')
    .select('*')
    .eq('payment_id', payment.subscription)
    .single()

  if (subscription) {
    const newEndDate = new Date(subscription.end_date)
    newEndDate.setMonth(newEndDate.getMonth() + 1)

    await supabase
      .from('subscriptions')
      .update({
        end_date: newEndDate.toISOString(),
        status: 'active',
      })
      .eq('id', subscription.id)
  }
}

async function processPaymentOverdue(supabase: any, payment: any) {
  await supabase
    .from('subscriptions')
    .update({ status: 'payment_failed' })
    .eq('payment_id', payment.subscription)
}
