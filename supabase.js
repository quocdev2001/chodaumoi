
const SUPABASE_URL = "https://rfigaqpbomdbmlvxxmwm.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_dhzABDPt7oJcVKhFVfGJmQ_aLxjUTtF";

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  
  SUPABASE_PUBLISHABLE_KEY,
  {
  auth: {
  persistSession: false,
  autoRefreshToken: true,
  detectSessionInUrl: true
  }
});
