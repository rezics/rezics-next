(module
  (memory (export "memory") 32 32)
  ;; The host serializes command input as compact JSON. A quoted field inside
  ;; an argument or game name has escaped quotes and cannot match this token.
  (data (i32.const 0) "\"loader\":\"fabric\"")
  (data (i32.const 64) "\"Choose a Fabric mod for this Minecraft version.\"")
  (data (i32.const 128) "\"Select a Fabric instance before installing Fabric mods.\"")
  (func (export "run") (param $in i32) (param $size i32) (param $out i32) (param $limit i32) (result i32)
    (local $i i32) (local $j i32)
    (block $missing
      (loop $scan
        (br_if $missing (i32.gt_u (i32.add (local.get $i) (i32.const 17)) (local.get $size)))
        (local.set $j (i32.const 0))
        (block $next
          (loop $match
            (br_if $next
              (i32.ne
                (i32.load8_u (local.get $j))
                (i32.load8_u (i32.add (local.get $in) (i32.add (local.get $i) (local.get $j))))))
            (local.set $j (i32.add (local.get $j) (i32.const 1)))
            (br_if $match (i32.lt_u (local.get $j) (i32.const 17))))
          (memory.copy (local.get $out) (i32.const 64) (i32.const 49))
          (return (i32.const 49)))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $scan)))
    (memory.copy (local.get $out) (i32.const 128) (i32.const 57))
    (i32.const 57)))
