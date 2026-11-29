/* DOM-only box layout component. Data and persistence are owned by the caller. */
(function(g){'use strict';g.FRBBoxComponent={render(children){const node=document.createElement('span');node.className='frb-layout-box';node.append(...children);return node;}};})(window);
