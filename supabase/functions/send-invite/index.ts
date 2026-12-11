import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { email, role, full_name, invited_by, inviter_role } = await req.json()

    if (!email || !role) {
      return new Response(
        JSON.stringify({ error: 'email and role are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const { data, error } = await supabase.auth.admin.inviteUserByEmail(email, {
      data: {
        role,
        full_name: full_name || email.split('@')[0],
      },
    })

    if (error) throw error

    // Auto-assign the inviting agent to the correct field based on their role
    const newUserId = data.user?.id
    if (newUserId && invited_by && (role === 'supplier' || role === 'jewellery_supplier')) {
      const field = inviter_role === 'jewellery_agent' ? 'assigned_jewellery_agent_id' : 'assigned_agent_id'
      await supabase.from('profiles').update({ [field]: invited_by }).eq('id', newUserId)
    }

    return new Response(
      JSON.stringify({ success: true, user_id: newUserId }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
