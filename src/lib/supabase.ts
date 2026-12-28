import { createClient } from '@supabase/supabase-js';

// This publishable key is designed for public browser clients.
export const SUPABASE_URL = 'https://qokjbyhtsyhbhtxlshaz.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_YElriKfEPtQy_1qvKzAreg_8O8DiXXW';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
