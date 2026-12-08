-- Optional starter designers for the Design Team
-- Run after 0001_initial_schema.sql if you want sample designers preloaded.

insert into public.designers (name, role, email, color_token, is_active)
values
  ('Aisha Khan', 'Senior UI/UX Designer', 'aisha@company.com', 'indigo', true),
  ('Daniel Park', 'Brand & Visual Designer', 'daniel@company.com', 'sky', true),
  ('Maya Patel', 'Product Designer', 'maya@company.com', 'emerald', true),
  ('Lucas Meyer', 'Motion & Graphic Designer', 'lucas@company.com', 'amber', true)
on conflict do nothing;
