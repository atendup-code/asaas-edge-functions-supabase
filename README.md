# Sistema de Gerenciamento de Assinaturas - Supabase Edge Function

Sistema completo para gerenciar assinaturas de usuários usando Supabase Edge Functions.

## 🚀 Instalação

### 1. Pré-requisitos

- Conta no Supabase
- Supabase CLI instalado (`npm install -g supabase`)
- Node.js instalado

### 2. Configurar o Projeto

```bash
# Fazer login no Supabase
supabase login

# Inicializar projeto (se ainda não tiver)
supabase init

# Criar a Edge Function
supabase functions new subscription-manager
```

### 3. Copiar os Arquivos

Copie o conteúdo do arquivo `index.ts` para:
```
supabase/functions/subscription-manager/index.ts
```

### 4. Criar o Banco de Dados

Execute o arquivo `schema.sql` no SQL Editor do Supabase Dashboard:

1. Acesse seu projeto no Supabase Dashboard
2. Vá em "SQL Editor"
3. Cole o conteúdo de `schema.sql`
4. Execute o script

### 5. Configurar Variáveis de Ambiente

Crie um arquivo `.env` na raiz do seu projeto:

```env
SUPABASE_URL=sua_url_do_supabase
SUPABASE_ANON_KEY=sua_chave_anonima
SUPABASE_SERVICE_ROLE_KEY=sua_service_role_key

# Configurações do Gateway de Pagamento (exemplo: Stripe)
PAYMENT_GATEWAY_API_KEY=sua_chave_api
PAYMENT_GATEWAY_SECRET=seu_secret
```

### 6. Deploy da Edge Function

```bash
# Deploy da função
supabase functions deploy subscription-manager

# Ou deploy com secrets
supabase secrets set PAYMENT_GATEWAY_API_KEY=sua_chave
supabase functions deploy subscription-manager
```

## 📋 Funcionalidades

### Ações Disponíveis

1. **create** - Criar nova assinatura
2. **cancel** - Cancelar assinatura existente
3. **get** - Obter assinatura do usuário
4. **update** - Atualizar/mudar plano
5. **webhook** - Processar webhooks do gateway de pagamento

### Endpoints da API

**Base URL**: `https://seu-projeto.supabase.co/functions/v1/subscription-manager`

#### Criar Assinatura
```javascript
POST /subscription-manager
Content-Type: application/json
Authorization: Bearer YOUR_USER_TOKEN

{
  "action": "create",
  "userId": "uuid-do-usuario",
  "planId": "uuid-do-plano",
  "paymentData": {
    "cardNumber": "4111111111111111",
    "cvv": "123",
    "expiryMonth": "12",
    "expiryYear": "2025"
  }
}
```

#### Obter Assinatura
```javascript
POST /subscription-manager
Content-Type: application/json
Authorization: Bearer YOUR_USER_TOKEN

{
  "action": "get",
  "userId": "uuid-do-usuario"
}
```

#### Cancelar Assinatura
```javascript
POST /subscription-manager
Content-Type: application/json
Authorization: Bearer YOUR_USER_TOKEN

{
  "action": "cancel",
  "userId": "uuid-do-usuario"
}
```

## 🔧 Integração com Gateway de Pagamento

### Opções Suportadas

O código está preparado para integração com:

- **Stripe**
- **Asaas** (brasileiro)
- **Mercado Pago**
- **PayPal**
- Outros gateways REST

### Exemplo de Integração com Asaas

```typescript
async function processPayment(paymentData: any, plan: any) {
  const asaasApiKey = Deno.env.get('ASAAS_API_KEY')
  
  const response = await fetch('https://www.asaas.com/api/v3/payments', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'access_token': asaasApiKey,
    },
    body: JSON.stringify({
      customer: paymentData.customerId,
      billingType: 'CREDIT_CARD',
      value: plan.price,
      dueDate: new Date().toISOString().split('T')[0],
      description: `Assinatura ${plan.name}`,
      creditCard: {
        holderName: paymentData.holderName,
        number: paymentData.cardNumber,
        expiryMonth: paymentData.expiryMonth,
        expiryYear: paymentData.expiryYear,
        ccv: paymentData.cvv
      }
    })
  })
  
  const result = await response.json()
  
  return {
    success: result.status === 'CONFIRMED',
    paymentId: result.id
  }
}
```

## 🎯 Uso no Cliente

### React/Next.js

```typescript
import { SubscriptionManager } from './subscription-manager'

const manager = new SubscriptionManager()

// Criar assinatura
await manager.createSubscription(userId, planId, paymentData)

// Verificar status
const subscription = await manager.getSubscription(userId)

// Cancelar
await manager.cancelSubscription(userId)
```

### React Native

```typescript
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

const createSubscription = async (planId) => {
  const { data, error } = await supabase.functions.invoke('subscription-manager', {
    body: {
      action: 'create',
      userId: user.id,
      planId,
      paymentData: { /* dados */ }
    }
  })
  
  return data
}
```

## 📊 Estrutura do Banco de Dados

### Tabelas Principais

1. **subscription_plans** - Planos disponíveis
2. **subscriptions** - Assinaturas dos usuários
3. **payment_history** - Histórico de pagamentos
4. **user_profiles** - Perfis estendidos dos usuários

### Diagrama

```
subscription_plans
├── id (UUID)
├── name
├── price
├── billing_cycle
└── features (JSONB)

subscriptions
├── id (UUID)
├── user_id (FK → auth.users)
├── plan_id (FK → subscription_plans)
├── status
├── start_date
├── end_date
└── auto_renew

payment_history
├── id (UUID)
├── subscription_id (FK → subscriptions)
├── user_id (FK → auth.users)
├── amount
├── status
└── payment_id
```

## 🔒 Segurança

### Row Level Security (RLS)

Todas as tabelas têm RLS habilitado:

- Usuários só acessam suas próprias assinaturas
- Planos são públicos (leitura)
- Histórico de pagamento é privado

### Autenticação

- Todas as requisições precisam do token JWT do Supabase
- Token é validado automaticamente pela Edge Function

## 🧪 Testes

### Testar a Edge Function Localmente

```bash
# Servir função localmente
supabase functions serve subscription-manager

# Fazer requisição de teste
curl -i --location --request POST 'http://localhost:54321/functions/v1/subscription-manager' \
  --header 'Authorization: Bearer YOUR_TOKEN' \
  --header 'Content-Type: application/json' \
  --data '{"action":"get","userId":"uuid-do-usuario"}'
```

## 📝 Webhooks

Configure a URL do webhook no seu gateway de pagamento:

```
https://seu-projeto.supabase.co/functions/v1/subscription-manager
```

Payload esperado:
```json
{
  "action": "webhook",
  "webhookData": {
    "event": "payment.success",
    "data": {
      "subscription_id": "uuid",
      "amount": 29.90
    }
  }
}
```

## 🚨 Tratamento de Erros

A função retorna erros no formato:

```json
{
  "error": "Mensagem de erro descritiva"
}
```

Status HTTP:
- 200: Sucesso
- 400: Erro de validação ou processamento

## 📈 Monitoramento

Acesse os logs no Supabase Dashboard:
1. Vá em "Edge Functions"
2. Selecione "subscription-manager"
3. Clique em "Logs"

## 🤝 Contribuindo

Para adicionar novos recursos:

1. Adicione nova ação no switch case
2. Implemente a função correspondente
3. Atualize a documentação
4. Faça deploy

## 📄 Licença

MIT

## 💡 Dicas

- Configure webhooks para renovação automática
- Implemente sistema de créditos proporcionais
- Adicione notificações por email
- Configure relatórios de receita
- Implemente testes de cartão de crédito
