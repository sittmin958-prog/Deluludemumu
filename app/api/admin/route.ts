import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

function generateStrongPassword(length = 12) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  return Array.from(crypto.randomBytes(length))
    .map((b) => chars[b % chars.length])
    .join('');
}

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !user) return NextResponse.json({ error: 'Invalid session' }, { status: 401 });

    const { data: adminProfile } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (adminProfile?.role !== 'admin') {
      return NextResponse.json({ error: 'Admin permission required' }, { status: 403 });
    }

    const body = await req.json();
    const { action } = body;

    if (action === 'create_customer') {
      const { email } = body;
      if (!email) return NextResponse.json({ error: 'Gmail ထည့်သွင်းပါ' }, { status: 400 });

      const generatedPassword = generateStrongPassword(12);
      const { data: newUser, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email: email.trim(),
        password: generatedPassword,
        email_confirm: true,
      });

      if (createErr) throw createErr;

      await supabaseAdmin.from('profiles').insert({
        id: newUser.user.id,
        email: email.trim(),
        role: 'customer',
        status: 'active',
        novel_quota: 5,
      });

      return NextResponse.json({ success: true, email: email.trim(), password: generatedPassword });
    }

    if (action === 'add_quota') {
      const { targetUserId, addAmount = 5 } = body;
      const { data: profile } = await supabaseAdmin
        .from('profiles')
        .select('novel_quota')
        .eq('id', targetUserId)
        .single();

      const newQuota = (profile?.novel_quota || 5) + addAmount;
      await supabaseAdmin.from('profiles').update({ novel_quota: newQuota }).eq('id', targetUserId);
      return NextResponse.json({ success: true, novel_quota: newQuota });
    }

    if (action === 'update_user_status') {
      const { targetUserId, status } = body;
      await supabaseAdmin.from('profiles').update({ status }).eq('id', targetUserId);
      return NextResponse.json({ success: true, status });
    }

    if (action === 'toggle_novel_visibility') {
      const { novelId, adminHidden } = body;
      await supabaseAdmin.from('novels').update({ admin_hidden: adminHidden }).eq('id', novelId);
      return NextResponse.json({ success: true, admin_hidden: adminHidden });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Server Error' }, { status: 500 });
  }
}
