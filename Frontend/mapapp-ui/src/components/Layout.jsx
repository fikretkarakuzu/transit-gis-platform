import Header from './Header'

import Map from '../pages/Map'

import { DrawingsPanelProvider } from '../context/DrawingsPanelContext'

import { SpatialQueryMapViewProvider } from '../context/SpatialQueryMapViewContext'

import { MapBasemapProvider } from '../context/MapBasemapContext'

import { MapLayerVisibilityProvider } from '../context/MapLayerVisibilityContext'

import { MapWmsProvider } from '../context/MapWmsContext'

import { MapHeatmapProvider } from '../context/MapHeatmapContext'

import { MapPoiVisibilityProvider } from '../context/MapPoiVisibilityContext'
import { MapTransportVisibilityProvider } from '../context/MapTransportVisibilityContext'
import { PoiMapBridgeProvider } from '../context/PoiMapBridgeContext'
import { LocationAnalysisProvider } from '../context/LocationAnalysisContext'

/** Harita sayfası yerleşimi — provider'lar + cam efektli üst bar + harita */
export default function MapPageLayout() {
  return (
    <div className="relative h-screen w-screen overflow-hidden overscroll-none">
      <MapBasemapProvider>
        <MapLayerVisibilityProvider>
          <MapWmsProvider>
            <MapHeatmapProvider>
              <MapPoiVisibilityProvider>
                <MapTransportVisibilityProvider>
                  <DrawingsPanelProvider>
                    <SpatialQueryMapViewProvider>
                      <PoiMapBridgeProvider>
                        <LocationAnalysisProvider>
                          <Header />
                          <Map />
                        </LocationAnalysisProvider>
                      </PoiMapBridgeProvider>
                    </SpatialQueryMapViewProvider>
                  </DrawingsPanelProvider>
                </MapTransportVisibilityProvider>
              </MapPoiVisibilityProvider>
            </MapHeatmapProvider>
          </MapWmsProvider>
        </MapLayerVisibilityProvider>
      </MapBasemapProvider>
    </div>
  )
}


