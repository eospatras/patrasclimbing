# Preamble for the grade charts that filters/routes.lua writes from the route
# data: it only draws. The filter decides the grade bins and the counts and
# calls grade_chart(labels, counts) in the chart's code.
import matplotlib.pyplot as plt
import numpy as np
import matplotlib.ticker as tck

colors = ['#0FA1D3', '#079DD0', '#E2F0B6', '#C5E26D', '#A8D324', '#A8D324', '#83B600', '#83B600', '#FFECC0', '#FFD980', '#FFC641', '#FFB61C', '#FFA00E', '#FF9105', '#FFCACA', '#FF9494', '#FF5F5F', '#F83A3A', '#E21D1D', '#D30A0A']
cm = 1/2.54  # centimeters in inches


def grade_chart(labels, counts):
    """Bar chart of how many routes fall in each grade bin.

    The y axis goes up in steps of 2 to the first even number at or above the
    largest count (at least 4), and the chart grows 0.5 cm for every step, so
    small sectors get short charts and big areas tall ones. An empty bin gets a
    thin bar so that its colour still shows; every second grade label is
    hidden so that the labels do not overlap.
    """
    top = max(4, -(-max(counts) // 2) * 2)
    figsize = (17*cm, (1.5 + 0.25*top)*cm)
    plt.style.use('ggplot')
    plt.rcParams["figure.figsize"] = figsize
    plt.subplots_adjust(left=0.3 / figsize[0], bottom=0.25 / figsize[1],
                        right=1 - 0.01 / figsize[0], top=1 - 0.2 / figsize[1])
    ax = plt.axes()
    ax.set_facecolor("#F4FAF4")
    plt.grid(c='#dfdfdf')
    ax.yaxis.set_tick_params(which='minor', color='#dfdfdf')
    ax.yaxis.set_minor_locator(tck.AutoMinorLocator(2))
    ax.grid(which='minor', linewidth=0.6, color='#efefef', linestyle='--')

    y = np.array([count if count else 0.1 for count in counts])
    plt.bar(np.array(labels), y, color=colors, width=0.9)
    plt.yticks(list(range(0, top + 1, 2)))
    for label in ax.xaxis.get_ticklabels()[1::2]:
        label.set_visible(False)
