import { createClient } from '@supabase/supabase-js';

const url = process.env.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;

if (!url || !key) {
  console.error('Missing Supabase URL or publishable key in .env.');
  process.exit(1);
}

const supabase = createClient(url, key);
const { data, error } = await supabase.from('todos').select('title').limit(1);
if (error) {
  console.error(`Supabase check failed: ${error.message}`);
  process.exit(1);
}
console.log(data?.[0]?.title ?? 'Connected; the todos table is empty.');
