default ferry = "outbound"
label main_menu:
    if renpy.can_load("1-1"):
        $ renpy.load("1-1")
    return
label start:
    scene expression Solid("#122b47")
    $ ferry = "The last ferry is ready to return."
    show text "[ferry]"
    pause 0.4
    $ renpy.block_rollback()
    $ renpy.checkpoint()
    pause 0.2
    $ renpy.save("1-1")
    $ renpy.quit()
label after_load:
    $ open(config.gamedir + "/returned.txt", "w").write(ferry)
    $ renpy.quit()
