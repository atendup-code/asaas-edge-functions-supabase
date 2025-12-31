# 🚀 Guia Rápido de Setup - Sistema de Assinaturas

## Passo 1: Preparar o Supabase

```bash
# Instalar Supabase CLI
npm install -g supabase

# Login
supabase login

# Inicializar projeto (se novo)
supabase init

# Linkar com projeto existente (opcional)
supabase link --project-ref seu-project-ref
```

## Passo 2: Criar o Banco de Dados

1. Acesse https://supabase.com/dashboard
2. Vá em "SQL Editor"
3. Cole e execute o conteúdo do arquivo `schema.sql`

## Passo 3: Configurar o Asaas

1. Crie uma conta em https://www.asaas.com
2. Acesse "Configurações" > "Integrações" > "API"
3. Copie sua chave de API
4. Configure o ambiente (sandbox ou production)

## Passo 4: Deploy da Edge Function

```bash
# Criar a função
supabase functions new subscription-manager

# Copiar o código
# Cole o conteúdo de index-asaas-complete.ts em:
# supabase/functions/subscription-manager/index.ts

# Configurar secrets
supabase secrets set ASAAS_API_KEY=sua_chave_api_asaas
supabase secrets set ASAAS_ENVIRONMENT=sandbox  # ou 'production'

# Deploy
supabase functions deploy subscription-manager
```

## Passo 5: Testar a Função

### Teste Local

```bash
# Servir função localmente
supabase functions serve subscription-manager --env-file .env.local

# Em outro terminal, fazer request
curl -i --location --request POST 'http://localhost:54321/functions/v1/subscription-manager' \
  --header 'Authorization: Bearer YOUR_ANON_KEY' \
  --header 'Content-Type: application/json' \
  --data '{
    "action": "get",
    "userId": "uuid-do-usuario"
  }'
```

### Teste em Produção

```javascript
// No seu app
const { data, error } = await supabase.functions.invoke('subscription-manager', {
  body: {
    action: 'create',
    userId: user.id,
    planId: 'uuid-do-plano',
    paymentData: {
      customerName: 'João Silva',
      cpfCnpj: '12345678900',
      phone: '11999999999',
      mobilePhone: '11999999999',
      postalCode: '01310-100',
      address: 'Av Paulista',
      addressNumber: '1000',
      province: 'Bela Vista',
      billingType: 'CREDIT_CARD',
      creditCard: {
        holderName: 'JOAO SILVA',
        number: '5162306219378829',
        expiryMonth: '12',
        expiryYear: '2028',
        ccv: '318'
      }
    }
  }
})

console.log(data)
```

## Passo 6: Configurar Webhooks do Asaas

1. No Asaas, vá em "Configurações" > "Webhooks"
2. Adicione a URL:
   ```
   https://seu-projeto.supabase.co/functions/v1/subscription-manager
   ```
3. Selecione os eventos:
   - PAYMENT_RECEIVED
   - PAYMENT_CONFIRMED
   - PAYMENT_OVERDUE
   - PAYMENT_DELETED

## Passo 7: Integrar no Seu App

### Instalação

```bash
npm install @supabase/supabase-js
```

### Código Exemplo

```typescript
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  'https://seu-projeto.supabase.co',
  'sua-anon-key'
)

// Criar assinatura
async function criarAssinatura(planId: string, dadosPagamento: any) {
  const { data: { user } } = await supabase.auth.getUser()
  
  const { data, error } = await supabase.functions.invoke('subscription-manager', {
    body: {
      action: 'create',
      userId: user.id,
      planId,
      paymentData: dadosPagamento
    }
  })
  
  if (error) {
    console.error('Erro:', error)
    return null
  }
  
  return data
}

// Verificar assinatura
async function verificarAssinatura() {
  const { data: { user } } = await supabase.auth.getUser()
  
  const { data } = await supabase.functions.invoke('subscription-manager', {
    body: {
      action: 'get',
      userId: user.id
    }
  })
  
  return data.subscription
}

// Cancelar assinatura
async function cancelarAssinatura() {
  const { data: { user } } = await supabase.auth.getUser()
  
  const { data } = await supabase.functions.invoke('subscription-manager', {
    body: {
      action: 'cancel',
      userId: user.id
    }
  })
  
  return data
}
```

## Passo 8: Listar Planos (Frontend)

```typescript
// Buscar planos disponíveis
async function buscarPlanos() {
  const { data: planos, error } = await supabase
    .from('subscription_plans')
    .select('*')
    .eq('is_active', true)
    .order('price', { ascending: true })
  
  return planos
}

// Exemplo de uso em React
function PlanosDeAssinatura() {
  const [planos, setPlanos] = useState([])
  
  useEffect(() => {
    buscarPlanos().then(setPlanos)
  }, [])
  
  return (
    <div>
      {planos.map(plano => (
        <div key={plano.id}>
          <h3>{plano.name}</h3>
          <p>R$ {plano.price}/{plano.billing_cycle}</p>
          <button onClick={() => assinar(plano.id)}>
            Assinar
          </button>
        </div>
      ))}
    </div>
  )
}
```

## Variáveis de Ambiente Necessárias

Crie um arquivo `.env.local` na raiz do projeto:

```env
# Supabase
SUPABASE_URL=https://seu-projeto.supabase.co
SUPABASE_ANON_KEY=sua-anon-key
SUPABASE_SERVICE_ROLE_KEY=sua-service-role-key

# Asaas
ASAAS_API_KEY=sua-api-key-asaas
ASAAS_ENVIRONMENT=sandbox  # ou 'production'
```

## Checklist Final

- [ ] Banco de dados criado (schema.sql executado)
- [ ] Edge Function deployada
- [ ] Secrets configurados no Supabase
- [ ] Conta Asaas criada e API key obtida
- [ ] Webhooks do Asaas configurados
- [ ] Teste de criação de assinatura realizado
- [ ] RLS habilitado e testado
- [ ] Planos de exemplo criados

## Próximos Passos

1. Personalizar os planos de assinatura
2. Adicionar mais métodos de pagamento (Boleto, PIX)
3. Implementar notificações por email
4. Criar dashboard de administração
5. Adicionar métricas e analytics
6. Implementar testes automatizados

## Suporte

- Documentação Asaas: https://docs.asaas.com
- Documentação Supabase: https://supabase.com/docs
- Suporte Asaas: suporte@asaas.com

## Dicas de Segurança

- ✅ Sempre use HTTPS
- ✅ Valide dados no backend
- ✅ Use RLS do Supabase
- ✅ Nunca exponha API keys no frontend
- ✅ Implemente rate limiting
- ✅ Monitore logs de erro
