-- K11 needs an ego-view action. Correct the existing C versions in place.
update public.codebook_versions c
set content = jsonb_set(c.content, '{cells}', (
  select jsonb_agg(
    case when cell->>'id' = 'action' then jsonb_set(cell, '{options}', (
      select jsonb_agg(choice order by position)
      from (
        select option as choice, ordinal::numeric as position
        from jsonb_array_elements(cell->'options') with ordinality as existing(option, ordinal)
        union all
        select jsonb_build_object('id', 'action.k11.straight', 'label', 'đi thẳng',
          'parent', 'conflict_type.k11'), ordinal::numeric + 0.5
        from jsonb_array_elements(cell->'options') with ordinality as existing(option, ordinal)
        where option->>'id' = 'action.k11.right_to_left'
          and not cell->'options' @> '[{"id":"action.k11.straight"}]'::jsonb
      ) choices
    )) else cell end order by cell_position)
  from jsonb_array_elements(c.content->'cells') with ordinality as cells(cell, cell_position)
)),
sha256 = case c.id
  when 'C.v1' then 'e6d13a28fcf5d05449c33f1e06352903bdfabdc2df5a59ed3be089364721cf92'
  when 'C.v2' then '035d1dc2254b77c5465de73e71d9fb2bcb12d085a1e65326ca2921514ae8b1ad'
  when 'C.v3' then 'a933c5460aff31aa93cebcd4776727ea3266bd4e35e46ed83fb641f738399cd3'
  when 'C.v4' then '13ed1395aa43ced52e1dc853e2288541c624035343254296c6616b548a56d845'
  when 'C.v5' then '3dee50efdae0c99922373833b5f422204d3eccf265309dced86686a53309b6a0'
  when 'C.v6' then 'ca469cab1508969b64840130b819b465fe57a7a107791ec7aa79712294a0d648'
end
where c.id in ('C.v1', 'C.v2', 'C.v3', 'C.v4', 'C.v5', 'C.v6');
