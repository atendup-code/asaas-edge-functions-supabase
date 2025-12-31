// Integração com Asaas - Gateway de Pagamento Brasileiro
// https://www.asaas.com

interface AsaasConfig {
  apiKey: string
  environment: 'production' | 'sandbox'
}

interface AsaasCustomer {
  id?: string
  name: string
  email: string
  cpfCnpj: string
  phone?: string
  mobilePhone?: string
  postalCode?: string
  address?: string
  addressNumber?: string
  complement?: string
  province?: string
  notificationDisabled?: boolean
}

interface AsaasPayment {
  customer: string
  billingType: 'BOLETO' | 'CREDIT_CARD' | 'PIX'
  value: number
  dueDate: string
  description?: string
  creditCard?: {
    holderName: string
    number: string
    expiryMonth: string
    expiryYear: string
    ccv: string
  }
  creditCardHolderInfo?: {
    name: string
    email: string
    cpfCnpj: string
    postalCode: string
    addressNumber: string
    phone: string
  }
}

class AsaasGateway {
  private apiKey: string
  private baseUrl: string

  constructor(config: AsaasConfig) {
    this.apiKey = config.apiKey
    this.baseUrl = config.environment === 'production' 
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

  // Criar ou obter cliente
  async createCustomer(customerData: AsaasCustomer) {
    // Verificar se cliente já existe
    if (customerData.cpfCnpj) {
      const existing = await this.findCustomerByCpfCnpj(customerData.cpfCnpj)
      if (existing) {
        return existing
      }
    }

    return await this.request('/customers', 'POST', customerData)
  }

  async findCustomerByCpfCnpj(cpfCnpj: string) {
    try {
      const result = await this.request(`/customers?cpfCnpj=${cpfCnpj}`)
      return result.data?.[0] || null
    } catch (error) {
      return null
    }
  }

  // Criar pagamento único
  async createPayment(paymentData: AsaasPayment) {
    return await this.request('/payments', 'POST', paymentData)
  }

  // Criar assinatura recorrente
  async createSubscription(subscriptionData: {
    customer: string
    billingType: string
    value: number
    nextDueDate: string
    cycle: 'MONTHLY' | 'QUARTERLY' | 'YEARLY'
    description?: string
  }) {
    return await this.request('/subscriptions', 'POST', subscriptionData)
  }

  // Cancelar assinatura
  async cancelSubscription(subscriptionId: string) {
    return await this.request(`/subscriptions/${subscriptionId}`, 'DELETE')
  }

  // Obter assinatura
  async getSubscription(subscriptionId: string) {
    return await this.request(`/subscriptions/${subscriptionId}`)
  }

  // Obter pagamento
  async getPayment(paymentId: string) {
    return await this.request(`/payments/${paymentId}`)
  }

  // Processar pagamento com cartão de crédito
  async processCardPayment(
    customerId: string,
    value: number,
    cardData: {
      holderName: string
      number: string
      expiryMonth: string
      expiryYear: string
      ccv: string
    },
    holderInfo: {
      name: string
      email: string
      cpfCnpj: string
      postalCode: string
      addressNumber: string
      phone: string
    },
    description?: string
  ) {
    const payment: AsaasPayment = {
      customer: customerId,
      billingType: 'CREDIT_CARD',
      value,
      dueDate: new Date().toISOString().split('T')[0],
      description,
      creditCard: cardData,
      creditCardHolderInfo: holderInfo,
    }

    return await this.createPayment(payment)
  }

  // Criar assinatura com cartão
  async createCardSubscription(
    customerId: string,
    value: number,
    cycle: 'MONTHLY' | 'QUARTERLY' | 'YEARLY',
    cardData: {
      holderName: string
      number: string
      expiryMonth: string
      expiryYear: string
      ccv: string
    },
    holderInfo: {
      name: string
      email: string
      cpfCnpj: string
      postalCode: string
      addressNumber: string
      phone: string
    },
    description?: string
  ) {
    // Primeiro criar a assinatura
    const subscription = await this.createSubscription({
      customer: customerId,
      billingType: 'CREDIT_CARD',
      value,
      nextDueDate: new Date().toISOString().split('T')[0],
      cycle,
      description,
    })

    // Depois atualizar com os dados do cartão
    const updated = await this.request(
      `/subscriptions/${subscription.id}`,
      'POST',
      {
        creditCard: cardData,
        creditCardHolderInfo: holderInfo,
      }
    )

    return updated
  }

  // Webhook de validação
  validateWebhook(payload: any, signature: string): boolean {
    // Implementar validação de assinatura do webhook
    // O Asaas não envia assinatura por padrão, mas você pode configurar
    return true
  }

  // Processar evento de webhook
  async processWebhookEvent(event: any) {
    const eventType = event.event

    switch (eventType) {
      case 'PAYMENT_RECEIVED':
        return {
          type: 'payment.success',
          paymentId: event.payment.id,
          subscriptionId: event.payment.subscription,
          value: event.payment.value,
        }

      case 'PAYMENT_CONFIRMED':
        return {
          type: 'payment.confirmed',
          paymentId: event.payment.id,
          subscriptionId: event.payment.subscription,
        }

      case 'PAYMENT_OVERDUE':
        return {
          type: 'payment.failed',
          paymentId: event.payment.id,
          subscriptionId: event.payment.subscription,
        }

      case 'PAYMENT_DELETED':
        return {
          type: 'payment.cancelled',
          paymentId: event.payment.id,
        }

      default:
        return {
          type: 'unknown',
          event: eventType,
        }
    }
  }
}

// Exportar para uso na Edge Function
export { AsaasGateway }
export type { AsaasConfig, AsaasCustomer, AsaasPayment }
