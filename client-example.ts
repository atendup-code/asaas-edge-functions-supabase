import { createClient } from '@supabase/supabase-js'

// Inicializar cliente Supabase
const supabase = createClient(
  'YOUR_SUPABASE_URL',
  'YOUR_SUPABASE_ANON_KEY'
)

// Classe para gerenciar assinaturas
class SubscriptionManager {
  
  // Criar nova assinatura
  async createSubscription(userId: string, planId: string, paymentData: any) {
    try {
      const { data, error } = await supabase.functions.invoke('subscription-manager', {
        body: {
          action: 'create',
          userId,
          planId,
          paymentData
        }
      })

      if (error) throw error
      return data
    } catch (error) {
      console.error('Erro ao criar assinatura:', error)
      throw error
    }
  }

  // Obter assinatura do usuário
  async getSubscription(userId: string) {
    try {
      const { data, error } = await supabase.functions.invoke('subscription-manager', {
        body: {
          action: 'get',
          userId
        }
      })

      if (error) throw error
      return data.subscription
    } catch (error) {
      console.error('Erro ao buscar assinatura:', error)
      throw error
    }
  }

  // Cancelar assinatura
  async cancelSubscription(userId: string) {
    try {
      const { data, error } = await supabase.functions.invoke('subscription-manager', {
        body: {
          action: 'cancel',
          userId
        }
      })

      if (error) throw error
      return data
    } catch (error) {
      console.error('Erro ao cancelar assinatura:', error)
      throw error
    }
  }

  // Atualizar plano
  async updateSubscription(userId: string, newPlanId: string) {
    try {
      const { data, error } = await supabase.functions.invoke('subscription-manager', {
        body: {
          action: 'update',
          userId,
          planId: newPlanId
        }
      })

      if (error) throw error
      return data
    } catch (error) {
      console.error('Erro ao atualizar assinatura:', error)
      throw error
    }
  }

  // Verificar se usuário tem acesso a um recurso
  async checkAccess(userId: string, feature: string) {
    const subscription = await this.getSubscription(userId)
    
    if (!subscription || subscription.status !== 'active') {
      return false
    }

    // Verificar se a data de expiração ainda é válida
    const now = new Date()
    const endDate = new Date(subscription.end_date)
    
    if (now > endDate) {
      return false
    }

    return true
  }

  // Listar todos os planos disponíveis
  async getPlans() {
    try {
      const { data, error } = await supabase
        .from('subscription_plans')
        .select('*')
        .eq('is_active', true)
        .order('price', { ascending: true })

      if (error) throw error
      return data
    } catch (error) {
      console.error('Erro ao buscar planos:', error)
      throw error
    }
  }

  // Obter histórico de pagamentos
  async getPaymentHistory(userId: string) {
    try {
      const { data, error } = await supabase
        .from('payment_history')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })

      if (error) throw error
      return data
    } catch (error) {
      console.error('Erro ao buscar histórico:', error)
      throw error
    }
  }
}

// Exemplo de uso em React/Next.js
export default function ExemploUso() {
  const subscriptionManager = new SubscriptionManager()

  // Exemplo: Criar assinatura
  const handleSubscribe = async (planId: string) => {
    const user = supabase.auth.getUser()
    
    const paymentData = {
      cardNumber: '4111111111111111',
      cvv: '123',
      expiryMonth: '12',
      expiryYear: '2025',
      // Outros dados de pagamento
    }

    try {
      const result = await subscriptionManager.createSubscription(
        user.id,
        planId,
        paymentData
      )
      
      console.log('Assinatura criada:', result)
      alert('Assinatura ativada com sucesso!')
    } catch (error) {
      alert('Erro ao criar assinatura')
    }
  }

  // Exemplo: Verificar status da assinatura
  const checkSubscriptionStatus = async () => {
    const user = await supabase.auth.getUser()
    
    const subscription = await subscriptionManager.getSubscription(user.data.user.id)
    
    if (subscription && subscription.status === 'active') {
      console.log('Usuário tem assinatura ativa')
      return true
    } else {
      console.log('Usuário não tem assinatura ativa')
      return false
    }
  }

  // Exemplo: Cancelar assinatura
  const handleCancelSubscription = async () => {
    const user = await supabase.auth.getUser()
    
    const confirmed = confirm('Tem certeza que deseja cancelar sua assinatura?')
    
    if (confirmed) {
      try {
        await subscriptionManager.cancelSubscription(user.data.user.id)
        alert('Assinatura cancelada')
      } catch (error) {
        alert('Erro ao cancelar')
      }
    }
  }

  // Exemplo: Fazer upgrade de plano
  const handleUpgrade = async (newPlanId: string) => {
    const user = await supabase.auth.getUser()
    
    try {
      await subscriptionManager.updateSubscription(user.data.user.id, newPlanId)
      alert('Plano atualizado com sucesso!')
    } catch (error) {
      alert('Erro ao atualizar plano')
    }
  }

  return (
    <div>
      {/* Seu componente aqui */}
    </div>
  )
}

export { SubscriptionManager }
