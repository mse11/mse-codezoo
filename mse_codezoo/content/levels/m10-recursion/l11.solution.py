from burrow import back_up, turn_from, turn_to


def explore():
    found = 0
    if item_here():
        grab()
        found = 1
    for side in sniff():
        turn_to(side)
        step(1)
        found = found + explore()
        back_up()
        turn_from(side)
    return found


say(explore())
